// Aviso de privacidad (Ley 1581 de 2012; Decreto 1074 de 2015, art. 2.2.2.25.3.3). ÚNICO archivo con su texto: las
// pantallas solo lo muestran. Borrador y fuentes: docs/datic/ley1581/AVISO_DE_PRIVACIDAD.md (mantener iguales).
// Al cambiar el texto o los dos datos de abajo, suba VERSION_AVISO.

export const VERSION_AVISO = 1;

export interface DatosAviso {
  /** Correo que recibe las consultas y reclamos sobre datos personales (@cali.gov.co). */
  correo: string;
  /** Página oficial de la Alcaldía donde está la política de tratamiento (https, cali.gov.co). */
  politica: string;
}

/** Los dos datos que pueden cambiar. Si alguno queda vacío o no es válido, el aviso NO se muestra en la app. */
export const DATOS_AVISO: DatosAviso = {
  // Provisional: se cambia cuando haya un buzón institucional de datos personales
  correo: 'erika.torres@cali.gov.co',
  politica: 'https://www.cali.gov.co/tic/publicaciones/1344/polticas-seguridad-de-la-informacin/'
};

/** Un trozo del texto: letra corriente o un enlace. */
export type ParteAviso = string | { texto: string; url: string };
export interface AvisoPrivacidad {
  titulo: string;
  /** Texto corto de la pantalla de ingreso; lo sigue el enlace al texto completo. */
  corto: string;
  secciones: { titulo: string; partes: ParteAviso[] }[];
  /** «Versión 1», al pie del texto completo. */
  version: string;
}

const CORREO = /^[a-z0-9._%+-]+@cali\.gov\.co$/i;
const POLITICA = /^https:\/\/([a-z0-9-]+\.)*cali\.gov\.co\/[^\s[\]<>"]+$/i;

/** El aviso listo para mostrar, o null si falta alguno de los dos datos (nunca se muestra un texto incompleto). */
export function avisoPrivacidad(datos: DatosAviso = DATOS_AVISO): AvisoPrivacidad | null {
  const correo = datos.correo.trim();
  const politica = datos.politica.trim();
  if (!CORREO.test(correo) || !POLITICA.test(politica)) return null;
  const escribir: ParteAviso = { texto: correo, url: 'mailto:' + correo };
  return {
    titulo: 'Aviso de privacidad',
    corto:
      'La Alcaldía de Santiago de Cali trata sus datos (nombre, correo y registro de actividad y, según el caso, ' +
      'cargo y celular) para gestionar los requerimientos de los entes de control y los planes de mejoramiento, ' +
      'conforme a la Ley 1581 de 2012. Conozca sus derechos y la política de tratamiento en el',
    secciones: [
      {
        titulo: 'Responsable del tratamiento',
        partes: [
          'Alcaldía Distrital de Santiago de Cali, Centro Administrativo Municipal (CAM), Avenida 2 Norte # 10-70, ' +
            'Santiago de Cali. Teléfono 195 y +57 (602) 885 6173. Dependencia que administra esta aplicación: ' +
            'Oficina de la Secretaría Privada y Despacho del Alcalde. Correo para asuntos de datos personales: ',
          escribir,
          '.'
        ]
      },
      {
        titulo: 'Datos de quien usa la aplicación',
        partes: [
          'De los servidores públicos y contratistas que la usan: nombre, correo institucional (@cali.gov.co), rol, ' +
            'dependencia, contraseña (se guarda protegida: nadie puede leerla) y, si la activan, la clave de la ' +
            'verificación en dos pasos. También queda el registro de sus ingresos (fecha y hora, navegador y ' +
            'dirección IP, que es el número de la conexión a internet), de los archivos que descargan, de las ' +
            'acciones que realizan (auditoría) y de los errores de la aplicación mientras la usan.'
        ]
      },
      {
        titulo: 'Datos de otras personas',
        partes: [
          'De los titulares de dependencias y del gabinete: nombre, cargo, correo y número de celular ' +
            'institucional o de contacto. De quienes firman los planes de mejoramiento y de los responsables de ' +
            'sus acciones: nombre y cargo. De los titulares de los entes de control: nombre y cargo. Los ' +
            'documentos y textos de los requerimientos y de los planes pueden contener datos de otras personas ' +
            'cuando el ente de control o la dependencia los incluye.'
        ]
      },
      {
        titulo: 'Para qué',
        partes: [
          'Para registrar, asignar, hacer seguimiento y responder los requerimientos de los entes de control y los ' +
            'planes de mejoramiento de la Alcaldía; avisar a los responsables (correo y WhatsApp) sobre ' +
            'vencimientos; controlar el acceso por rol y dependencia y proteger las cuentas; dejar constancia ' +
            'verificable de quién hizo qué (auditoría); generar informes de gestión y conservar los documentos ' +
            'según las normas de archivo.'
        ]
      },
      {
        titulo: 'Sus derechos',
        partes: [
          'Conocer, actualizar y rectificar sus datos; pedir prueba de la autorización cuando esta sea necesaria; ' +
            'ser informado del uso de sus datos; presentar quejas ante la Superintendencia de Industria y Comercio ' +
            'después de agotar la consulta o el reclamo ante la Alcaldía; pedir la supresión o revocar la ' +
            'autorización cuando proceda (no procede si existe un deber legal de conservar el dato); y acceder ' +
            'gratis a sus datos.'
        ]
      },
      {
        titulo: 'Cómo ejercerlos',
        partes: [
          'Escriba a ',
          escribir,
          '. Las consultas se responden en máximo 10 días hábiles y los reclamos en máximo 15 días hábiles. Si hace ' +
            'falta más tiempo, le informaremos el motivo y la nueva fecha: hasta 5 días hábiles más para las ' +
            'consultas y hasta 8 para los reclamos (Ley 1581 de 2012, arts. 14 y 15).'
        ]
      },
      {
        titulo: 'Política de tratamiento',
        partes: [
          'Puede consultar la Política de Tratamiento de Datos Personales de la Alcaldía de Santiago de Cali en la ' +
            'página ',
          {
            texto: 'Políticas de seguridad de la información y protección de datos personales',
            url: politica
          },
          ' (cali.gov.co). Los cambios sustanciales de la política o de este aviso se informan en la pantalla de ' +
            'ingreso.'
        ]
      },
      {
        titulo: 'Datos sensibles',
        partes: [
          'La aplicación no pide datos sensibles ni datos de niños, niñas o adolescentes. Si un documento que usted ' +
            'carga los contiene, solo se tratan para la finalidad del requerimiento.'
        ]
      }
    ],
    version: 'Versión ' + VERSION_AVISO
  };
}
