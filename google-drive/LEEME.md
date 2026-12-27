# Cómo activar el almacenamiento en la nube (Google Drive)

Esto solo entra en acción cuando una foto, un video o un modelo 3D pesa
demasiado para ir directo en el mensaje de chat. Lo normal sigue
mandándose igual que siempre, sin tocar Google para nada. No hace
falta tarjeta en ningún lado.

Se usa **una sola cuenta de Google**, creada aparte y dedicada
solamente a esto (no es la cuenta personal de nadie). La configuras
una vez tú, acá abajo, y después queda puesta — nadie más ve ni toca
esta configuración; simplemente funciona para las tres cuentas del
chat (Papá, Hija, Amor) cuando alguna necesite subir o bajar un
archivo pesado.

## 0. Crear la cuenta de Google dedicada a esto

Crea una cuenta de Gmail nueva, solo para esto (por ejemplo algo como
`archivos.chatpapahija@gmail.com`). Anota el correo y la contraseña en
un lugar seguro — la vas a necesitar en el paso 3, y de nuevo cada vez
que el navegador pida iniciar sesión para subir/bajar un archivo
pesado (la primera vez en cada dispositivo).

## 1. Crear el proyecto en Google Cloud Console

1. Ir a https://console.cloud.google.com/ con esa misma cuenta nueva
   (o con cualquier otra que ya tengas — da igual cuál la crea, lo
   importante es cuál se agrega como usuaria de prueba en el paso 3).
2. Arriba a la izquierda, "Seleccionar proyecto" → "Proyecto nuevo".
   Ponle un nombre, por ejemplo "mensajero-familia". No pide tarjeta
   ni forma de pago para esto.

## 2. Habilitar la API de Drive

1. Menú → "APIs y servicios" → "Biblioteca".
2. Buscar "Google Drive API" → abrir → "Habilitar".

## 3. Configurar la pantalla de consentimiento

1. "APIs y servicios" → "Pantalla de consentimiento de OAuth".
2. Tipo de usuario: **Externo**.
3. Nombre de la app (lo que va a mostrar el popup al autorizar, por
   ejemplo "Chat Papá & Hija"), tu correo de soporte, y guardar.
4. En "Público objetivo" / "Usuarios de prueba", agregar **el correo
   de la cuenta dedicada** que creaste en el paso 0 (solo ese, uno
   nada más). Mientras la app se quede en modo "Prueba" (Testing, que
   es el estado por defecto) no hace falta que Google la revise ni
   tiene fecha de vencimiento — puede quedar así para siempre.
5. En "Permisos" (Scopes), no hace falta agregar nada a mano: el
   permiso que pide la app (`drive.file`, solo ve los archivos que
   ella misma sube) ya es de los que no piden revisión extra.

## 4. Crear las credenciales (Client ID)

1. "APIs y servicios" → "Credenciales" → "Crear credenciales" → "ID de
   cliente de OAuth".
2. Tipo de aplicación: **Aplicación web**.
3. En "Orígenes de JavaScript autorizados", agregar:
   `https://odeado.github.io`
4. Crear. Te va a mostrar un "Client ID" que termina en
   `.apps.googleusercontent.com`.

## 5. Completar la configuración en el sitio

Abrir `js/config.js` en tu PC y completar:

- `GOOGLE_CLIENT_ID`: pegar el Client ID del paso anterior.

Nada más — ya no hay que anotar el correo de nadie acá, porque los
tres usan la misma cuenta.

## 6. Publicar

`git add/commit/push` como siempre.

## Cómo se ve para ustedes

Cuando a alguien (Papá, Hija o Amor) le toque subir o bajar un
archivo pesado por primera vez en su dispositivo, el navegador va a
mostrar el típico popup de Google ("Elige una cuenta" / "Esta app
quiere acceder a Google Drive"). Ahí hay que iniciar sesión con la
cuenta dedicada del paso 0 (el correo y la contraseña que anotaste),
no con la cuenta personal de cada quien. Una vez hecho eso en ese
dispositivo, queda andando solo por un buen rato; cuando el navegador
vuelva a pedirlo, es la misma cuenta de nuevo.

Como los tres entran con la misma cuenta, todos los archivos quedan
en el mismo Drive y cualquiera puede verlos y bajarlos — no hace
falta compartir nada entre cuentas.

## Si algún día quieren revisar o borrar los archivos subidos

Entrando a https://drive.google.com con la cuenta dedicada, en
"Reciente" o buscando el nombre, ahí aparecen todos.

## 7. Clave para los enlaces del visor 3D

Quien recibe un enlace no inicia sesión, y Google pide una clave de API para eso.

1. En https://console.cloud.google.com/apis/credentials, con el mismo proyecto del
   Client ID: "Crear credenciales" → "Clave de API".
2. En "Restricciones de aplicaciones" elegir "Sitios web" y agregar
   `https://odeado.github.io/*`.
3. En "Restricciones de API" elegir "Restringir clave" → solo "Google Drive API".
4. Guardar, copiar la clave y pegarla entre las comillas de `GOOGLE_API_KEY`
   en `js/config.js`.

La clave queda a la vista en la página; por eso importan las dos restricciones.
Mientras esté vacía, el visor no muestra "Crear enlace".
