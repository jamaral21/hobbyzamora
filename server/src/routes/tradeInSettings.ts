import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
const numberSetting = (key: string, fallback: number): number => {
  const value = Number(process.env[key]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

router.get('/', authenticate, requireRole('ADMIN', 'STAFF'), (_req, res) => {
  const usdClpRate = numberSetting('POS_USD_CLP_RATE', 0);
  const eurClpRate = numberSetting('POS_EUR_CLP_RATE', 0);
  return res.json({
    usdClpRate: usdClpRate > 0 ? usdClpRate : null,
    eurClpRate: eurClpRate > 0 ? eurClpRate : null,
    tcgTradeInPercent: numberSetting('POS_TRADE_IN_PERCENT', 70),
    tcgHighStockTradeInPercent: numberSetting('POS_TRADE_IN_HIGH_STOCK_PERCENT', 60),
    highStockThreshold: Math.max(1, Math.floor(numberSetting('POS_TRADE_IN_HIGH_STOCK_THRESHOLD', 3))),
    tcgConditionPercentages: {
      NM: numberSetting('POS_TRADE_IN_NM_PERCENT', 100),
      LP: numberSetting('POS_TRADE_IN_LP_PERCENT', 85),
      MP: numberSetting('POS_TRADE_IN_MP_PERCENT', 70),
      HP: numberSetting('POS_TRADE_IN_HP_PERCENT', 50),
      DMG: numberSetting('POS_TRADE_IN_DMG_PERCENT', 30),
    },
    storeConditionPercentages: {
      SEALED: numberSetting('POS_TRADE_IN_STORE_SEALED_PERCENT', 100),
      OPENED_COMPLETE: numberSetting('POS_TRADE_IN_STORE_OPENED_PERCENT', 70),
      INCOMPLETE: numberSetting('POS_TRADE_IN_STORE_INCOMPLETE_PERCENT', 40),
    },
    storeTradeInPercent: numberSetting('POS_STORE_TRADE_IN_PERCENT', 60),
    roundingIncrement: Math.max(1, Math.floor(numberSetting('POS_TRADE_IN_ROUNDING_INCREMENT', 500))),
  });
});

export default router;
