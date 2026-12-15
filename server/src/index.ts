import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables BEFORE importing routes
dotenv.config();

import { Prisma, PrismaClient } from '@prisma/client';
import { sendPresaleArrivalEmail } from './lib/emailService.js';
import { getPresalePaymentExpiry } from './lib/presaleUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Routes
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import inventoryRoutes from './routes/inventory.js';
import cartRoutes from './routes/cart.js';
import customerRoutes from './routes/customers.js';
import analyticsRoutes from './routes/analytics.js';
import instagramRoutes from './routes/instagram.js';
import reviewsRoutes from './routes/reviews.js';
import posRoutes from './routes/pos.js';
import paymentRoutes from './routes/payments.js';
import chatRoutes from './routes/chat.js';
import wishlistRoutes from './routes/wishlist.js';
import presaleRoutes from './routes/presale.js';
import shipmentsRoutes from './routes/shipments.js';
import uploadsRoutes from './routes/uploads.js';
import siteMaintenanceRoutes from './routes/siteMaintenance.js';
import adminUsersRoutes from './routes/adminUsers.js';
import clientErrorRoutes from './routes/clientErrors.js';
import tcgQualityConfigRoutes from './routes/tcgQualityConfig.js';
import tcgVariantRoutes from './routes/tcgVariants.js';
import priceChartingRoutes from './routes/priceCharting.js';
import tradeInSettingsRoutes from './routes/tradeInSettings.js';
import pricesRoutes from './routes/prices.js';

// Initialize Prisma
export const prisma = new PrismaClient();

// Create Express app
const app = express();
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 'loopback');

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use('/api/client-errors', express.json({ limit: '8kb' }), clientErrorRoutes);
app.use(express.json({ limit: '100mb' }));

// Serve uploaded files
const resolveUploadsDir = () => {
  if (process.env.UPLOADS_DIR) {
    return path.resolve(process.env.UPLOADS_DIR);
  }

  const sharedUploads = '/var/www/hobbyzamora/shared/uploads';
  if (fs.existsSync(sharedUploads)) {
    return sharedUploads;
  }

  return path.resolve(process.cwd(), 'uploads');
};

const uploadsDir = resolveUploadsDir();
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/instagram', instagramRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/presale', presaleRoutes);
app.use('/api/shipments', shipmentsRoutes);
app.use('/api/upload', uploadsRoutes);
app.use('/api/site-maintenance', siteMaintenanceRoutes);
app.use('/api/admin/users', adminUsersRoutes);
app.use('/api/admin/tcg-qualities', tcgQualityConfigRoutes);
app.use('/api/tcg', tcgVariantRoutes);
app.use('/api/pricecharting', priceChartingRoutes);
app.use('/api/settings/trade-in', tradeInSettingsRoutes);
app.use('/api/prices', pricesRoutes);

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📦 API available at http://localhost:${PORT}/api`);
  console.log(`🗂️ Uploads served from ${uploadsDir}`);
});

// ─── Presale expiration job ──────────────────────────────────────────────────
// Runs every 15 minutes. Marks NOTIFIED reservations past their expiresAt as
// EXPIRED, then reassigns released slots FIFO to PENDING reservations when possible.
// Any unreassigned slots are restored to sellable stock.
async function expirePresaleReservations() {
  try {
    const now = new Date();
    const reassignNow = new Date();
    const expired = await prisma.presaleReservation.findMany({
      where: {
        status: 'NOTIFIED',
        expiresAt: { lte: now },
      },
      select: { id: true, productId: true, quantity: true },
    });

    if (expired.length === 0) return;

    type PromotedReservation = {
      id: string;
      reservedPrice: Prisma.Decimal | null;
      user: { name: string; email: string };
      product: { name: string; price: Prisma.Decimal };
    };

    let promotedForEmail: PromotedReservation[] = [];
    const promotedByProduct: Record<string, number> = {};
    let claimedExpired: typeof expired = [];

    await prisma.$transaction(async (tx) => {
      claimedExpired = [];
      for (const reservation of expired) {
        const claimed = await tx.presaleReservation.updateMany({
          where: {
            id: reservation.id,
            status: 'NOTIFIED',
            expiresAt: { lte: now },
          },
          data: { status: 'EXPIRED' },
        });
        if (claimed.count > 0) claimedExpired.push(reservation);
      }

      if (claimedExpired.length === 0) return;

      // Restore sellable stock per product (group by productId)
      const countByProduct = claimedExpired.reduce<Record<string, number>>((acc, r) => {
        acc[r.productId] = (acc[r.productId] ?? 0) + r.quantity;
        return acc;
      }, {});

      for (const [productId, count] of Object.entries(countByProduct)) {
        const product = await tx.product.findUnique({
          where: { id: productId },
          select: { id: true, isPresale: true, status: true, presalePaymentHours: true },
        });

        let promotedCount = 0;
        if (product?.isPresale && product.status === 'ACTIVE') {
          const pendingToNotify = await tx.presaleReservation.findMany({
            where: { productId, status: 'PENDING' },
            orderBy: { createdAt: 'asc' },
            include: {
              user: { select: { name: true, email: true } },
              product: { select: { name: true, price: true } },
            },
          });

          let slots = 0;
          const reservationsToNotify = pendingToNotify.filter((reservation) => {
            if (slots >= count) return false;
            slots += reservation.quantity;
            return true;
          });

          if (reservationsToNotify.length > 0) {
            const expiresAt = getPresalePaymentExpiry(reassignNow, product.presalePaymentHours);
            await tx.presaleReservation.updateMany({
              where: {
                id: { in: reservationsToNotify.map((r) => r.id) },
                status: 'PENDING',
              },
              data: { status: 'NOTIFIED', notifiedAt: reassignNow, expiresAt },
            });

            promotedCount = reservationsToNotify.reduce((total, reservation) => total + reservation.quantity, 0);
            promotedForEmail = [...promotedForEmail, ...reservationsToNotify];
          }
        }

        promotedByProduct[productId] = promotedCount;
        const remainingForStock = Math.max(0, count - promotedCount);

        if (remainingForStock > 0) {
          await tx.product.update({
            where: { id: productId },
            data: { stock: { increment: remainingForStock } },
          });
        }
      }
    });

    if (promotedForEmail.length > 0) {
      await Promise.all(
        promotedForEmail.map((r) =>
          sendPresaleArrivalEmail(
            r.user.email,
            r.user.name,
            r.product.name,
            r.id,
            parseFloat((r.reservedPrice ?? r.product.price).toString()),
          ).catch((err) => {
            console.error(`[presale] Error al enviar email de reasignación a ${r.user.email}:`, err);
          })
        )
      );
    }

    const promotedTotal = Object.values(promotedByProduct).reduce((acc, v) => acc + v, 0);
    console.log(`[presale] Expiradas ${claimedExpired.length} reserva(s). Reasignadas FIFO: ${promotedTotal}.`);
  } catch (err) {
    console.error('[presale] Error en job de expiración:', err);
  }
}

async function closeExpiredPresaleProducts() {
  try {
    const now = new Date();
    const result = await prisma.product.updateMany({
      where: {
        isPresale: true,
        status: 'ACTIVE',
        presaleEndDate: { lte: now },
      },
      data: { status: 'HIDDEN' },
    });

    if (result.count > 0) {
      console.log(`[presale] Cerradas ${result.count} preventa(s) vencidas por fecha.`);
    }
  } catch (err) {
    console.error('[presale] Error al cerrar preventas vencidas:', err);
  }
}

async function runPresaleMaintenance() {
  await expirePresaleReservations();
  await closeExpiredPresaleProducts();
}

// Run once at startup, then every 15 minutes
runPresaleMaintenance();
setInterval(runPresaleMaintenance, 15 * 60 * 1000);

// Graceful shutdown
process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
