# Términos — Kaia-Pay

Resumen de los *Términos, Condiciones y Contrato de Participación* de Kaia-Pay, versión `prod-2026-12-v1.0`. El texto que obliga es el contrato que cada participante acepta electrónicamente al activar su cuenta; si algo difiere de este resumen, prevalece el contrato. Términos publicados: [pay.kaialatam.com/terminos.html](https://pay.kaialatam.com/terminos.html).

## Quién opera

Kaia-Pay es operado a título personal por **Carlos Alberto Olivera Terrazas**, persona natural domiciliada en el Estado Plurinacional de Bolivia («el Operador»).

## Publisher del plugin (Claude Directory)

El plugin de Kaia-Pay en el Claude Directory es **publicado por ValidMe LLC** ([validme.tech](https://validme.tech/)), únicamente como *Publisher* del listing. ValidMe LLC no opera el servicio de cobros ni es parte del contrato.

## Acceso

- **Producción:** solo por invitación personal. No hay registro público. La invitación está ligada a un correo y a un nombre completo, sirve una sola vez y vence.
- **Sandbox:** entorno de pruebas separado, de registro libre en [sandbox.pay.kaialatam.com/sandbox/signup](https://sandbox.pay.kaialatam.com/sandbox/signup). Los pagos son simulados y no se mueven fondos. Una cuenta del Sandbox no da acceso a producción.

El participante registra una cuenta bancaria a su propio nombre y responde por la custodia de sus credenciales y por el uso que hagan de ellas los agentes de IA que configure.

El conector personalizado y el plugin usan el mismo servidor de producción, `https://mcp.pay.kaialatam.com/mcp`. La API REST atiende en `https://api.pay.kaialatam.com`, y el Sandbox, en `https://sandbox.pay.kaialatam.com`.

## El servicio

Kaia-Pay permite generar cobros con QR en bolivianos, consultarlos, darles seguimiento y anularlos desde agentes de IA, por MCP y por API. Se ofrece «tal cual» y «según disponibilidad»: puede haber demoras, interrupciones y errores.

Kaia-Pay no es una entidad financiera ni de intermediación financiera, y el Operador no capta depósitos. Los cobros los procesa un proveedor habilitado de pagos QR, en proceso de adecuación ante la Autoridad de Supervisión del Sistema Financiero (A.S.F.I.) («el Procesador»), junto con las entidades financieras de cada parte.

## Límites y plazo

- Los límites se configuran por comercio. Salvo que el Operador asigne otros, son **Bs 100 por transacción** y **Bs 500 acumulados en 7 días móviles**. Los vigentes se consultan en la plataforma.
- La habilitación inicial dura **30 días calendario** desde la activación, salvo que el Operador la otorgue por más tiempo o sin vencimiento. Al vencer no se generan cobros nuevos; los anteriores siguen su curso.

## Uso permitido

El acceso es para uso propio del participante. Según la cláusula 7 del contrato, el participante se obliga a no realizar operaciones comerciales sujetas al control de la administración tributaria (Servicio de Impuestos Nacionales), entre ellas la venta habitual de bienes o servicios. Tampoco puede usar la plataforma para fines ilícitos o fraude, fraccionar operaciones para eludir los límites, ceder o revender el acceso, vulnerar o sobrecargar la plataforma, ni usar cuentas de terceros.

El Operador puede pausar, suspender, revocar o cancelar el acceso, las invitaciones, los cobros pendientes o las funciones.

## Uso del QR

El QR y sus enlaces los emite el servidor. Quien tenga el QR o el enlace puede pagar mientras siga vigente. El comercio confirma el monto y la glosa antes de mostrarlo. El conector OAuth no incluye herramientas de reembolso ni de cambio de cuenta.

## Comisión

La participación no tiene costo de membresía. Se cobra una **comisión de procesamiento de hasta el 1,5 %** del monto de cada transacción. El porcentaje concreto se fija al invitar o activar al participante, se deduce automáticamente y no es reembolsable.

## Liquidaciones

El Procesador liquida los cobros en la cuenta bancaria que el participante indicó al registrarse, en hasta **24 horas hábiles**. **Kaia-Pay no recibe, retiene ni transfiere esos fondos.**

Kaia-Pay solo informa el resultado que reporta el Procesador para cada dispersión: por correo cuando se confirma o se rechaza, por webhook si el participante lo configuró, y en la consulta `get_latest_settlement`. Esa información es referencial y puede llegar con demora. Ante cualquier diferencia prevalecen los registros del Procesador y del banco.

## Responsabilidad

En la medida que permita la ley, el Operador no responde por daños indirectos, lucro cesante ni fallas de terceros, como proveedores de pago, bancos, conectividad o los agentes de IA del participante. Si se determina alguna responsabilidad, se limita al monto del cobro afectado.

## Este repositorio

El código de este repositorio se distribuye con licencia [MIT](LICENSE). La licencia cubre el código, no el uso del servicio de cobros.

## Ley aplicable

Rigen las leyes del Estado Plurinacional de Bolivia. Las controversias que no se resuelvan de buena fe se someten a los tribunales competentes de Santa Cruz de la Sierra o a conciliación y arbitraje conforme a la Ley N.º 708.

## Contacto

Carlos Alberto Olivera Terrazas · carlos.olivera@kaialatam.com
