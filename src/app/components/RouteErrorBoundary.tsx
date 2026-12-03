import { useEffect, useRef } from 'react';
import { useRouteError, useLocation, useRevalidator } from 'react-router';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { Button } from './design-system/Button';
import { createClientErrorIncidentId, reportClientError } from '../lib/clientErrorLogger';

export function RouteErrorBoundary() {
  const error = useRouteError();
  const location = useLocation();
  const revalidator = useRevalidator();
  const incidentId = useRef(createClientErrorIncidentId());

  useEffect(() => {
    void reportClientError(error, location.pathname, incidentId.current);
  }, [error, location.pathname]);

  const refreshPage = () => window.location.reload();
  const retryRoute = () => {
    revalidator.revalidate();
    window.setTimeout(() => window.location.reload(), 100);
  };

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <section className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive">
          <AlertTriangle aria-hidden="true" className="h-6 w-6" />
        </div>
        <p className="mb-2 text-sm font-medium uppercase text-muted-foreground">Error inesperado</p>
        <h1 className="mb-3 text-2xl font-semibold">No pudimos mostrar esta página</h1>
        <p className="mb-7 max-w-prose text-muted-foreground">
          Actualiza la página o vuelve a intentar. Si el problema continúa, comparte este código con soporte.
        </p>
        <p className="mb-8 font-mono text-sm text-muted-foreground" role="status">
          Incidente: {incidentId.current}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={refreshPage}>
            <RotateCw aria-hidden="true" className="h-4 w-4" />
            Actualizar página
          </Button>
          <Button type="button" variant="outline" onClick={retryRoute}>
            <RotateCw aria-hidden="true" className="h-4 w-4" />
            Reintentar
          </Button>
          <Button type="button" variant="ghost" onClick={() => { window.location.assign('/'); }}>
            <Home aria-hidden="true" className="h-4 w-4" />
            Ir al inicio
          </Button>
        </div>
      </section>
    </main>
  );
}
