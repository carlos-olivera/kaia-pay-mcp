# Privacidad — Kaia-Pay

Cómo se tratan los datos al usar el plugin, el MCP y la API de Kaia-Pay. Está alineado con la cláusula 11 del contrato `prod-2026-12-v1.0`. Política publicada: [pay.kaialatam.com/privacidad.html](https://pay.kaialatam.com/privacidad.html).

## Responsable

**Carlos Alberto Olivera Terrazas** opera Kaia-Pay a título personal, en Bolivia, y es el responsable del tratamiento de los datos del servicio de pagos. Contacto: carlos.olivera@kaialatam.com.

**ValidMe LLC** solo publica el plugin en el Claude Directory. No opera el servicio de pagos ni es responsable del tratamiento de sus datos.

## Qué es este repositorio

Contiene el plugin de Claude, la vista del QR, la especificación de la API, un SDK y ejemplos. No guarda comercios, pagos ni credenciales, y no incluye claves de API ni secretos. El plugin se conecta a `https://mcp.pay.kaialatam.com/mcp`; el SDK, a `https://api.pay.kaialatam.com` o a `https://sandbox.pay.kaialatam.com`.

## Qué datos circulan al usar el plugin

- **Acceso.** El comercio inicia sesión con OAuth (Auth0), con los scopes `kp:read` y `kp:charge`. El servidor identifica al comercio por el token de acceso.
- **Cobros.** El conector envía el monto y la glosa que indicó el comercio y recibe el estado, la referencia y el QR. Las consultas de ventas leen los cobros de esa misma cuenta.
- **Quien paga.** Confirma en su app bancaria, fuera de Claude. Si la respuesta trae su documento, llega enmascarado.
- **Dispersiones.** `get_latest_settlement` devuelve montos, estado y la cuenta de abono enmascarada. Los avisos por correo o webhook van a los datos que registró el comercio.

Lo que se escribe en el chat también lo trata el proveedor del agente que use (por ejemplo, Anthropic u OpenAI), según sus propias políticas.

## Qué datos trata el servicio

Nombre, cédula de identidad, fecha de nacimiento, correo, celular, cuenta bancaria, dirección IP y registros de uso. Se usan solo para operar la plataforma, prevenir fraude, registrar al beneficiario ante el procesador de pagos QR y dejar evidencia de la aceptación del contrato.

El Sandbox no necesita datos reales de pago: basta un correo y un nombre de comercio de prueba. No cargue en él datos personales de terceros.

## Con quién se comparten

Solo con los proveedores necesarios para prestar el servicio: el procesador de pagos QR habilitado, la infraestructura en la nube y Auth0 para el inicio de sesión.

## Qué no hace el plugin

No pide una cuenta de destino ni de liquidación, y no ofrece reembolsos por OAuth.

## Conservación y derechos

Este repositorio no conserva datos del servicio. Puede pedir el acceso, la rectificación o la eliminación de sus datos a carlos.olivera@kaialatam.com, sujeto a las obligaciones de conservación que correspondan.

## Contacto

Carlos Alberto Olivera Terrazas · carlos.olivera@kaialatam.com
