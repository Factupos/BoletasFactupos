/**
 * Libro de PRUEBA (datos ficticios) con la misma estructura que el real:
 *  Numero_De_Rifas: A número · C vendedor (cédula) · D nombre · E teléfono · F dirección · H código · L abonos · M saldo
 *  Notificaciones:  B2 afiche · D2 logo · E2 encabezado · F2 términos · B7 tema · B8 términos sí/no · B10 página del vendedor (Si) · AQ2 control · AX2 página de vendedores · AY2 página para elegir más números
 *  Configuracion:   B2 nombre del negocio
 *  Vendedores:      A cédula · B nombre · C celular
 */
import crypto from 'node:crypto';

export const TEST_SECRET = 'clave-de-prueba-solo-local';

/**
 * Enlace corto de varias boletas (?b=) armado como lo arma VendedoresGit (_buildVariasUrl_, docs/ENLACE-VARIAS-BOLETAS.md),
 * con Node y sin el código de apps-script/src: sirve de referencia independiente para las pruebas y para npm run dev.
 * lista: [[número, código H], …] en el orden del mensaje → valor de b.
 */
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const b62 = (n, len) => { let s = ''; for (let i = 0; i < len; i++) { s = B62[n % 62] + s; n = Math.floor(n / 62); } return s; };
export function variasB(lista, key) {
  const nums = lista.map(([n]) => parseInt(String(n).replace(/[^\d]/g, ''), 10));
  const cds = lista.map(([, cd]) => encodeURIComponent(String(cd === null || cd === undefined ? '' : cd).trim().replace(/^0+/, '')));
  const h = crypto.createHmac('sha256', key).update('BV1|' + nums.join(',') + '|' + cds.join(',')).digest();
  let f = 0;
  for (let i = 0; i < 6; i++) f = f * 256 + h[i];
  return nums.map((n) => b62(n, 3)).join('') + b62(f % 218340105584896, 8);
}

export function book(base = 'http://localhost:5173') {
  const notif = Array.from({ length: 10 }, () => Array(51).fill(''));
  notif[1][49] = 'https://factuposvt-demo.github.io/';        // AX2 página de vendedores (VendedoresGit, ficticia)
  notif[1][50] = 'https://factupos.github.io/Toyoclasicos/';   // AY2
  notif[0][1] = 'Fondo';
  notif[1][1] = `${base}/fixtures/poster.png`;
  notif[1][3] = `${base}/fixtures/logo.png`;
  notif[1][4] = `${base}/fixtures-nocors/hero.png`;   // sin CORS: obliga a usar el proxy del servidor
  notif[1][5] = `${base}/fixtures/poster.png`;
  notif[6][1] = 1;
  notif[7][1] = 'Si';
  notif[8][1] = '';
  notif[9][1] = '';                                    // B10 vacío = botón a AY2 · con «Si», página del vendedor sobre AX2
  notif[1][42] = '';                                   // AQ2 vacío = servidor activo

  const row = (n, nombre, tel, dir, codigo, abonos, saldo, vend = '') => [n, '', vend, nombre, tel, dir, '', codigo, '', '', '', abonos, saldo];
  return {
    Numero_De_Rifas: [
      ['Número', 'B', 'C', 'Nombre', 'Teléfono', 'Dirección', 'G', 'Código', 'I', 'J', 'K', 'Abonos', 'Saldo'],
      row('0001', 'María Fernanda Gómez Restrepo', '300 123 4567', 'Cra 45 # 12-34, Barrio La Floresta, Medellín', '000123', 50000, 0),
      row('0027', 'Juan Pérez', '311 555 0000', 'Calle 10 # 5-20', '777', 20000, 30000, '80011111'),
      row('0427', 'Ana Lucía', '320 000 1111', 'Vereda El Carmen', '4271', '15.000', ''),
      row('0100', '', '', '', '', '', ''),
      row('9999', 'Nombre extremadamente largo para comprobar que el texto se ajusta correctamente en la imagen', '3001112233', 'Dirección muy larga con muchos detalles, apartamento 1201, torre 3, conjunto residencial Los Almendros', '1', '1.250.000,50', '-5000')
    ],
    Notificaciones: notif,
    Configuracion: [['Clave', 'Valor'], ['Nombre', 'Gran Rifa DG']],
    Vendedores: [
      ['Cédula', 'Nombre', 'Celular'],
      ['80011111', 'Vendedor Uno', '+57 300 123 4567'],
      ['80022222', 'Vendedor Dos', '']
    ]
  };
}
