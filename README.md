# 💬 Mensajero familiar

Conversaciones privadas Papá–Hija y Papá–Amor en tiempo real. Página estática (GitHub Pages) + Firebase (Auth + Firestore).
Papá accede a ambas conversaciones; Hija y Amor solo a la suya. Fotos comprimidas y guardadas en base64 (sin Storage, sin tarjeta).

## Configuración (una sola vez)

1. **Crear proyecto** en https://console.firebase.google.com (plan gratis Spark).
2. **Authentication → Método de acceso →** habilitar *Correo electrónico/contraseña*.
3. **Authentication → Usuarios → Agregar usuario:** crear las 3 cuentas: `papa@chat-familia.local`, `hija@chat-familia.local` y `amor@chat-familia.local` (no son correos reales, solo nombres de usuario) con sus claves.
4. **Authentication → Configuración → Acciones del usuario →** desmarcar *Habilitar creación (registro)*. Así nadie más puede crearse cuenta.
5. **Authentication → Configuración → Dominios autorizados →** agregar `odeado.github.io`.
6. **Firestore Database → Crear base de datos** (modo producción, región `southamerica-east1` o la más cercana).
7. Publicar las reglas e índices de `firebase.json` y `firestore.indexes.json`. Para un proyecto con historial existente, seguir primero [la guía de actualización](docs/actualizacion.md).
8. **Configuración del proyecto → Tus apps → Web (</>)** → copiar la config y pegarla en `js/config.js`, junto con los 3 correos.
9. Subir a GitHub y activar **Settings → Pages → Deploy from branch → main / (root)**.

URL: `https://odeado.github.io/mensajero/`

## Uso
- Escribe **Papá**, **Hija** o **Amor** y la clave; la sesión queda guardada en el teléfono.
- El botón **+** reúne Fotos, Nota de voz, Emojis, Juegos, Tarjetas, Texto grande y Álbum. La barra deja el resto del espacio para escribir.
- En ese mismo panel están **Activar/Desactivar avisos** y **Cerrar sesión**.
- **+ → Tema** permite elegir **Original · Cristal** (el diseño actual, predeterminado) o **Dark · Carbón** (fondos negros y grises con los mismos bordes, transparencias y acentos verdes). La elección se guarda por dispositivo y se conserva al recargar; también se actualiza entre pestañas del mismo navegador. Si el almacenamiento está bloqueado, puedes cambiar el tema durante la sesión.
- En el APK 1.5.2, **+ → Avisos Android** permite configurar los avisos, probar su sonido y permitirlos con la pantalla apagada. El estado del contacto aparece solo en el encabezado; la franja superior se muestra únicamente si hay mensajes pendientes de otra conversación e identifica a la persona.
- Los envíos rechazados aparecen en su conversación con **Reintentar**. Se guardan en este dispositivo mediante IndexedDB; sin almacenamiento disponible, se conservan durante la sesión. Los pendientes sin conexión siguen a cargo de la caché de Firestore.
- Si alguien olvida su clave: Consola Firebase → Authentication → Usuarios → ⋮ → Restablecer contraseña (o borrar y crear de nuevo).
- Para cambiar de usuario: **+ → Cerrar sesión**.
- En el teléfono: menú del navegador → *Agregar a pantalla de inicio* para usarlo como app.

## Funciones
- 🧊 **Mini vistas previas:** los modelos 3D (GLB/FBX) y las tarjetas animadas se ven en movimiento dentro de su mensaje, solo mientras están en pantalla. Toca un modelo para girarlo, pausar su animación o elegir otra. Los archivos pesados de la nube muestran su miniatura en cada dispositivo después de abrirlos por primera vez.
- 🔗 **Visor 3D con enlaces (`visor.html`):** abre un GLB/FBX, toca "Crear enlace" y mándalo por correo. El archivo se sube al Drive compartido y cualquiera con el enlace puede verlo y descargarlo, sin cuenta. En el inicio del visor se puede dejar de compartir.
- 🎞️ Los GIF de hasta 540 KB se envían con su movimiento; los más pesados van como foto.
- 🗣️ **Dictado:** **+ → Dictado** convierte una frase en texto en el campo del mensaje, en español de Chile. Habla y haz una pausa: solo se inserta el resultado confirmado y la escucha termina automáticamente. Vuelve a tocar **Dictado** para agregar otra frase. **Detener** cancela la escucha pendiente sin modificar lo que ya estaba escrito. Puedes corregir el texto antes de tocar **Enviar**. Cerrar el menú no cancela la escucha; cambiar de chat, enviar, escribir manualmente o salir de la app la detiene. Si el navegador no ofrece reconocimiento de voz, la app muestra una alternativa: usar el dictado del teclado del teléfono.
- 🔗 Los enlaces se vuelven clicables solos (`https://…`, `www.…` o `youtube.com/…`); en el APK se abren en el navegador sin salir del chat.
- 😊 Selector de emojis · emojis solos se ven grandes (stickers).
- ❤️ Reacciones: mantener apretado (o doble clic) un mensaje.
- 🦄 Mi perfil: toca tu nombre arriba a la derecha para cambiar **cómo te llamas** y tu avatar.
  El nombre se sincroniza con la otra persona y con los avisos.
- 🔍 Buscar mensajes: lupa arriba a la derecha. Busca por palabra, frase o fecha en los mensajes cargados; **Buscar más atrás** carga más historial del mismo chat. Salta
  al mensaje encontrado con un destello.
- 🎙️ Notas de voz: toca el micrófono para grabar (hasta 90 segundos), y vuelve a tocarlo
  para enviar. Tienes botones para cancelar o enviar mientras grabas.
- 🖼️ Álbum del chat: desde **+ → Álbum**, o desde Fotos → **Álbum del chat**,
  se ven todas las fotos compartidas y se abren a pantalla completa.
- 📮 Foto con marco y fecha: activa el interruptor en el menú de fotos para enviarla
  estilo postal, con el día y la hora estampados.
- ✨ Foto viva: en el menú de fotos activa **Foto viva** y elige **Paneo** (la foto se
  mueve lenta, tipo Ken Burns) o **Fade** (aparece suave y respira). Si eliges varias
  fotos de la galería, se envían como una postal que las va pasando sola con fade
  (hasta 4). Se combina con el marco postal y se abre a pantalla completa al tocarla.
- 🎮 Juegos en tiempo real: Gato, 4 en línea, Damas, Cachipún y Jenga (botón 🎮 junto a la cámara).
- 📷 Fotos: modal propio con **Cámara** (vista en vivo dentro del chat) y **Galería**.
  La cámara se abre en un panel al costado (o como hoja inferior en el celular), con
  linterna (si el teléfono la tiene), zoom (pellizco, rueda del mouse o tocando la etiqueta)
  y cambio de cámara. En la frontal se usa un flash de pantalla al disparar.
- ✨ Texto grande: escribe una palabra en el chat y toca el botón ✨ para enviarla como
  sticker con estilo (Neón, Oro, Fuego, Hielo, Candy o Cristal).
- 🔔 Notificaciones: tocar la campana. Llegan mientras la app está abierta o en segundo plano.
  En iPhone solo funcionan si la app se agregó a la pantalla de inicio.
- 📲 Instalable como app (ícono propio).

## Avisos con sonido en el APK
- El APK usa el canal de notificación **Mensajes** con sonido y vibración del sistema.
- Para que lleguen y suenen con la app minimizada o la pantalla apagada:
  **+ → Avisos Android → Permitir avisos con pantalla apagada**.
- En Xiaomi/Redmi además hay que activar **Autostart**, poner **Sin restricciones** en el ahorro de batería
  y bloquear la app en la lista de recientes.
- Para comprobar el sonido: **+ → Avisos Android → Probar sonido del aviso**.
- Si no suena, revisar que el teléfono no esté en silencio/No molestar y que
  Ajustes → Apps → Mensajero → Notificaciones → **Mensajes** tenga sonido activado.


## Seguridad
- La `apiKey` de Firebase es pública por diseño; la protección real está en `firestore.rules`. Las nuevas reglas requieren publicarse para proteger el servicio en producción.
- Nadie puede crear mensajes a nombre del otro ni borrar mensajes.
- Los mensajes se muestran con nodos de texto y enlaces creados con el DOM (sin `innerHTML` con datos del usuario), así que no hay riesgo de inyección de código.

## Desarrollo y validación

`npm ci` instala las herramientas de desarrollo. `npm test` prueba el aislamiento de leídos y la captura del destinatario. `npm run test:rules` ejecuta las pruebas de autorización con un emulador local y proyecto `demo-mensajero` (requiere Java 21 en PATH). No utiliza la base real.

Para Android: `Compilar_APK_Mensajero.bat`. El monitor nativo se autentica como Papá; las cuentas Hija y Amor usan la sesión web. Ver [actualización y despliegue](docs/actualizacion.md).
