import { connection, NextResponse, type NextRequest } from 'next/server';
import { fakeApprove, isFakePayPal } from '@/server/paypal';

/**
 * PayPal de mentira para probar el flujo completo en desarrollo (PAYPAL_ENV=fake).
 * En producción no existe: devuelve 404.
 */
export async function GET(req: NextRequest) {
  await connection();
  if (!isFakePayPal()) return new NextResponse('No encontrado', { status: 404 });
  const token = req.nextUrl.searchParams.get('token') ?? '';
  const action = req.nextUrl.searchParams.get('accion');
  if (action === 'pagar' || action === 'cancelar') {
    const to = fakeApprove(token, action === 'pagar');
    if (!to) return new NextResponse('Orden desconocida', { status: 404 });
    return NextResponse.redirect(to, 303);
  }
  const safe = encodeURIComponent(token);
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>PayPal de prueba</title>
<body style="font-family:system-ui;max-width:420px;margin:40px auto;padding:0 16px">
<h1>PayPal de prueba</h1><p>Esto es solo para desarrollo. No se cobra nada.</p>
<p><a id="pagar" href="?token=${safe}&accion=pagar">Pagar US$ 2</a></p>
<p><a id="cancelar" href="?token=${safe}&accion=cancelar">Cancelar</a></p>
</body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
