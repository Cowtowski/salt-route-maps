
// ---------- Español: translates the app's own words on screen (property names and notes stay as written) ----------
(function(){
  try { var qp = new URLSearchParams(location.search).get("lang");          // a link ending ?lang=es opens the app in Spanish
    if (qp === "es" || qp === "en"){ localStorage.setItem("routemaps:lang", qp); history.replaceState(null, "", location.pathname + location.hash); } } catch(e){}
  var LANG = (function(){ try { return localStorage.getItem("routemaps:lang") || "en"; } catch(e){ return "en"; } })();
  window.__LANG = LANG;
  window.__setLang = function(l){ try { localStorage.setItem("routemaps:lang", l); } catch(e){} location.reload(); };
  window.__flagMX = '<svg viewBox="0 0 21 12" width="21" height="12" style="vertical-align:-1px;border-radius:2px;box-shadow:0 0 0 1px #0002" aria-hidden="true"><rect width="7" height="12" fill="#006847"/><rect x="7" width="7" height="12" fill="#fff"/><rect x="14" width="7" height="12" fill="#ce1126"/><circle cx="10.5" cy="6" r="1.8" fill="#8c5b2b"/></svg>';
  var D = {
    "Loading...": "Cargando...",
    // sign-in
    "Drivers: enter the PIN the office gave you.": "Conductores: escriban el PIN que les dio la oficina.", "Drivers: enter your PIN. Helpers: enter your phone number.": "Conductores: escriban su PIN. Ayudantes: escriban su número de teléfono.", "PIN or phone number": "PIN o número de teléfono", "Add helper": "Agregar ayudante",
    "Crew Sign-In": "Iniciar sesión (equipo)", "Admin Sign-In": "Iniciar sesión (admin)", "🔑 Admin Sign-In": "🔑 Iniciar sesión (admin)",
    "Your PIN": "Su PIN", "Admin password": "Contraseña de admin", "Signing in…": "Iniciando sesión…",
    "Couldn't reach the office. Check your signal and try again.": "No se pudo conectar con la oficina. Revise su señal e intente de nuevo.",
    "Too many wrong PINs. Wait 10 minutes and try again.": "Demasiados PIN incorrectos. Espere 10 minutos e intente de nuevo.",
    "Your access has ended. Ask the office for a new PIN.": "Su acceso terminó. Pida un PIN nuevo a la oficina.",
    "That PIN isn't right. Check it and try again.": "Ese PIN no es correcto. Revíselo e intente de nuevo.",
    "That password isn't right.": "Esa contraseña no es correcta.",
    // header & menus
    "ADMIN": "ADMIN", "Undo": "Deshacer", "Hide map": "Ocultar mapa", "Show map": "Mostrar mapa", "Route lines": "Líneas de ruta",
    "File ▾": "Archivo ▾", "Menu ▾": "Menú ▾", "🗺️ Map": "🗺️ Mapa", "📋 List": "📋 Lista", "‹ Back to list": "‹ Volver a la lista", "👥 Drivers": "👥 Conductores", "Layout when opened": "Diseño al abrir", "Auto (fit the screen)": "Automático (según la pantalla)",
    "Mobile": "Móvil", "Desktop": "Computadora", "⚙ Settings": "⚙ Ajustes", "📊 Storm progress": "📊 Progreso de la tormenta",
    "🚚 Truck & helpers": "🚚 Camión y ayudantes", "🚚 Truck": "🚚 Camión", "🏭 Dump Locations": "🏭 Sitios de descarga", "Metal/Scrap": "Metal/Chatarra", "🚗 Drive": "🚗 Manejar", "Nearest first": "Más cercanos primero", "🔔 Notifications": "🔔 Notificaciones", "🔔 Send notification": "🔔 Enviar notificación", "🔔 Turn on": "🔔 Activar", "Not now": "Ahora no", "Send me a test": "Enviarme una prueba", "Get a notification when the office changes your runs or orders, even with the app closed.": "Reciba una notificación cuando la oficina cambie sus rutas u órdenes, incluso con la app cerrada.", "✅ Notifications are on. You'll get one when the office changes your runs or orders, even with the app closed.": "✅ Las notificaciones están activadas. Recibirá una cuando la oficina cambie sus rutas u órdenes, incluso con la app cerrada.", "🔔 Notifications are on": "🔔 Notificaciones activadas", "Turning on…": "Activando…", "Sending…": "Enviando…", "Sent. It should show up in a few seconds.": "Enviada. Debería aparecer en unos segundos.", "Wait a minute before sending another test.": "Espere un minuto antes de enviar otra prueba.", "On iPhone, notifications only work from the app on your home screen.": "En iPhone, las notificaciones solo funcionan desde la app en la pantalla de inicio.", "🔔 Notifications are blocked": "🔔 Notificaciones bloqueadas", "East-West Disposal is for drivers.": "East-West Disposal es solo para conductores.", "Sign out of this phone": "Cerrar sesión en este teléfono", "Crew sign out": "Cerrar sesión (equipo)",
    "Admin sign out": "Cerrar sesión (admin)", "⬆ Publish to site": "⬆ Publicar en el sitio", "Import…": "Importar…", "Print current view": "Imprimir esta vista",
    "Export CSV (spreadsheet)": "Exportar CSV (hoja de cálculo)", "Export KML (Google Earth / My Maps)": "Exportar KML (Google Earth / My Maps)",
    "Export GeoJSON": "Exportar GeoJSON", "Export backup (.json)": "Exportar copia de seguridad (.json)", "(CSV, KML, GeoJSON, JSON)": "(CSV, KML, GeoJSON, JSON)",
    "🔓 Crew Sign-In (show codes)": "🔓 Iniciar sesión (equipo, mostrar códigos)", "English": "English",
    "👀 View only. Tap a route to see its stops, drive it or share it.": "👀 Solo lectura. Toque una ruta para ver sus paradas o manejarla.",
    "Show all": "Mostrar todo", "＋ New list": "＋ Lista nueva", "Select all": "Seleccionar todo", "Clear all": "Quitar todo", "None": "Ninguno",
    // list view
    "🚗 Drive": "🚗 Manejar", "📍 Drop pin": "📍 Poner pin", "Zoom to list": "Ver toda la lista", "Hide": "Ocultar", "Show": "Mostrar", "More ▾": "Más ▾",
    "Duplicate list": "Duplicar lista", "Reverse order": "Invertir orden", "⬇ Save map for offline": "⬇ Guardar mapa sin conexión",
    "Clear ✓ Done marks": "Quitar marcas ✓", "Export this list (CSV)": "Exportar esta lista (CSV)", "Export this list (KML)": "Exportar esta lista (KML)",
    "Delete list": "Borrar lista", "Search an address or place, press Enter": "Busque una dirección o lugar y presione Enter",
    "Drag ⋮⋮ (or use ▲▼) to change order. Drag a pin on the map to move it.": "Arrastre ⋮⋮ (o use ▲▼) para cambiar el orden. Arrastre un pin en el mapa para moverlo.",
    "Drag ⋮⋮ to reorder. Editing a place never changes its position.": "Arrastre ⋮⋮ para reordenar. Editar un lugar no cambia su posición.",
    "Click the map to drop a pin": "Toque el mapa para poner un pin", "Edit": "Editar", "Directions": "Cómo llegar", "Map": "Mapa",
    // popup
    "Street View": "Street View", "Aerial": "Aéreo", "Street View ↗": "Street View ↗", "Loading Street View…": "Cargando Street View…",
    "Open in Google Maps ↗": "Abrir en Google Maps ↗", "📄 Site map": "📄 Plano del sitio", "Satellite": "Satélite", "Satellite + labels": "Satélite + nombres",
    "▶ Start service": "▶ Iniciar servicio", "▶ Submit Work": "▶ Enviar trabajo", "🚗 Drive": "🚗 Ir", "1. Bin size": "1. Tamaño del contenedor", "2. Service": "2. Servicio", "3. Material": "3. Material", "4. Payment (COD)": "4. Pago (contra entrega)", "optional": "opcional",
    "5. Bin number": "5. Número de contenedor", "6. Photos and comments": "6. Fotos y comentarios", "📷 Add photo": "📷 Agregar foto", "📷 Add photos": "📷 Agregar fotos", "📷 Take a Picture": "📷 Tomar una foto", "🖼️ Upload From Gallery": "🖼️ Subir de la galería", "📝 Notes": "📝 Notas", "◀ Go Back": "◀ Regresar", "Map pins": "Pines del mapa", "Bigger buttons": "Botones más grandes", "High contrast": "Alto contraste", "Display on this phone": "Pantalla en este teléfono", "Updating the app…": "Actualizando la app…", "📲 Text it now from the office number": "📲 Enviar mensaje ahora desde el número de la oficina", "1. Number of lifts": "1. Número de levantamientos", "2. Number of bags": "2. Número de bolsas", "3. Photos and comments": "3. Fotos y comentarios", "How many lifts?": "¿Cuántos levantamientos?", "How many bags?": "¿Cuántas bolsas?", "East-West Commercial": "East-West Comercial", "🚚 Assign routes": "🚚 Asignar rutas", "👷 Helpers": "👷 Ayudantes", "Salt Box Count:": "Cajas de sal:", "Notes:": "Notas:", "Cancel": "Cancelar", "At least 1 photo required": "Se requiere al menos 1 foto", "🔄 New version of the app — tap to update": "🔄 Nueva versión de la app — toca para actualizar", "Updating…": "Actualizando…", "6. Photos": "6. Fotos", "and comments": "y comentarios", "✓ Submit Work": "✓ Enviar trabajo",
    "Placement": "Colocación", "Pick-Up": "Recogida", "Exchange": "Cambio", "Dump & Return": "Vaciar y regresar", "Garbage/Junk": "Basura/Desechos", "Inert": "Inerte", "Other": "Otro", "Weight & Load": "Peso y carga", "Dirt": "Tierra", "Brick": "Ladrillo", "Concrete": "Concreto", "Bulk": "Voluminoso", "Mixed": "Mixto", "Waste": "Desechos", "Custom bin size": "Tamaño personalizado", "Mixed: is it Waste or Inert?": "Mixto: ¿desechos o inerte?", "Custom bin size (e.g. 30 yd)": "Tamaño personalizado (ej. 30 yd)",
    "What material?": "¿Qué material?", "Amount collected": "Monto cobrado", "Required before you can submit": "Obligatorio para enviar", "Comments for the office (optional)": "Comentarios para la oficina (opcional)", "Enter your passcode.": "Escriba su código de acceso.", "Your passcode": "Su código", "Sign In": "Iniciar sesión", "Signing in…": "Iniciando sesión…",
    "That passcode isn't right. Check it and try again.": "Ese código no es correcto. Revíselo e intente de nuevo.", "Too many wrong tries. Wait 10 minutes and try again.": "Demasiados intentos. Espere 10 minutos e intente de nuevo.",
    "Your access has ended. Ask the office for a new passcode.": "Su acceso terminó. Pida un código nuevo a la oficina.", "Signed in as": "Sesión iniciada como", "📲 Add to Home Screen": "📲 Agregar a la pantalla de inicio", "✓ Added to your home screen": "✓ Agregada a su pantalla de inicio", "Coming soon": "Próximamente",
    "Salt runs, Drive mode, site maps": "Rutas de sal, modo manejo, mapas", "Today's sales orders": "Órdenes de hoy", "Loading today's orders…": "Cargando las órdenes de hoy…",
    "🚛 New order added to your list": "🚛 Nueva orden en su lista", "🚛 Your orders were updated": "🚛 Sus órdenes cambiaron", "🏠 East-West sections": "🏠 Secciones de East-West", "🔑 Use a different passcode": "🔑 Usar otro código", "Turn on Precise Location for your browser in the phone's Settings.": "Active la ubicación precisa para su navegador en los ajustes del teléfono.", "Submit Work": "Enviar trabajo", "Submit": "Enviar", "🗺 Normal map": "🗺 Mapa normal", "🧭 Driving map": "🧭 Mapa de manejo", "Mapbox satellite": "Satélite Mapbox", "Start": "Iniciar", "Service": "servicio", "ended": "terminado", "Start service?": "¿Iniciar servicio?", "End service?": "¿Terminar servicio?", "Start service again?": "¿Iniciar servicio otra vez?", "⏱️ Start Service": "⏱️ Iniciar servicio", "■ End Service": "■ Terminar servicio", "See": "Ver", "Scope": "alcance", "▶ See Scope": "▶ Ver alcance", "✓ Submit": "✓ Enviar", "Quantity": "Cantidad", "OK": "OK", "Work": "trabajo", "📍 While this app is open, your location is shared with the office.": "📍 Mientras esta app está abierta, su ubicación se comparte con la oficina.", "📍 Your location is shared with the office while this app is open.": "📍 Su ubicación se comparte con la oficina mientras esta app está abierta.", "Voice on": "Voz activada", "🚗 Drive here": "🚗 Ir aquí", "Drive here from where you are": "Ir aquí desde donde está", "✓ Record Progress": "✓ Registrar avance", "✓ Recorded · undo": "✓ Registrado · deshacer", "📷 Photo": "📷 Foto",
    // record progress form
    "Work completed": "Trabajo realizado", "Materials": "Materiales", "Comments": "Comentarios", "✓ Save": "✓ Guardar", "Cancel": "Cancelar", "Save": "Guardar",
    "Bulk Salt Used": "Sal a granel usada", "Salt Bags Used": "Bolsas de sal usadas", "Ice Melt Bags Used": "Bolsas de derretidor de hielo usadas",
    "Salt Box Empty/Needs Re-fill": "Caja de sal vacía / necesita rellenar",
    "Re-filled Salt Box": "Caja de sal rellenada",
    "Anything the office should know (blocked lot, cars in the way, damage…)": "Algo que la oficina deba saber (estacionamiento bloqueado, carros en el camino, daños…)",
    "Saving stops the timer.": "Al guardar se detiene el cronómetro.", "⏱ Service run:": "⏱ Servicio:",
    // truck & helpers
    "🚚 Who's driving?": "🚚 ¿Quién maneja?", "🚚 Truck & helpers": "🚚 Camión y ayudantes", "Truck #": "Camión #", "Truck # (e.g. 208)": "Camión # (ej. 208)",
    "Helper's First & Last Name:": "Nombre y apellido del ayudante:", "Helper's First & Last Name": "Nombre y apellido del ayudante", "(leave blank if none)": "(déjelo en blanco si no hay)",
    "＋ Add another Helper": "＋ Agregar otro ayudante", "Remove this helper": "Quitar este ayudante", "Your name": "Su nombre",
    "Type your name.": "Escriba su nombre.", "Type your truck number.": "Escriba el número de camión.",
    "Saved on this phone and added to each completed stop.": "Se guarda en este teléfono y se agrega a cada parada completada.",
    // drive
    "Skip ▶": "Saltar ▶", "◎ Recenter": "◎ Centrar", "End": "Terminar", "You're here": "Ya llegó", "Arrived": "Llegó", "Getting directions…": "Buscando la ruta…",
    "Finding your location…": "Buscando su ubicación…", "That's the first stop": "Esa es la primera parada", "That's the last stop": "Esa es la última parada",
    "🗺️ Navigate to this stop in Google Maps": "🗺️ Ir a esta parada con Google Maps", "Previous stop": "Parada anterior",
    "Can't get a GPS fix yet. Make sure location is on.": "Todavía no hay señal GPS. Asegúrese de que la ubicación esté activada.",
    "⚠ Already serviced on this run": "⚠ Ya se dio servicio en esta ruta", "Service all again": "Dar servicio a todas otra vez",
    "Only this run counts. The same property on another run isn't affected.": "Solo cuenta esta ruta. La misma propiedad en otra ruta no cambia.",
    "Nothing left to drive": "No quedan paradas", "Checking which stops are done…": "Revisando qué paradas están hechas…",
    "Every stop on this run is already done.": "Todas las paradas de esta ruta ya están hechas.", "Route complete. Every stop is done.": "Ruta terminada. Todas las paradas están hechas.",
    // location
    "Turn on location?": "¿Activar la ubicación?", "📍 Allow location": "📍 Permitir ubicación", "Not now": "Ahora no", "Allow": "Permitir",
    "While using the app": "Mientras se usa la app", "Waiting for your browser…": "Esperando al navegador…",
    "Drive mode uses your phone's GPS to show where you are and give turn-by-turn directions to each stop on the route.": "El modo Manejar usa el GPS del teléfono para mostrar dónde está y darle indicaciones a cada parada de la ruta.",
    "Next, your browser will ask to allow location. Tap": "Después, el navegador le pedirá permitir la ubicación. Toque",
    "). Your location stays on this device and isn't saved or shared.": "). Su ubicación se queda en este teléfono y no se guarda ni se comparte.",
    "(or": "(o", "📍 Location is blocked": "📍 La ubicación está bloqueada", "Try again": "Intentar de nuevo",
    "Location is on. Tap 🚗 Drive to start.": "La ubicación está activada. Toque 🚗 Manejar para empezar.",
    "Couldn't get a GPS fix yet. Make sure Location is turned on.": "Todavía no hay señal GPS. Asegúrese de que la ubicación esté activada.",
    "This browser can't use GPS": "Este navegador no puede usar GPS",
    // toasts & misc
    "Saved on this phone": "Guardado en este teléfono", "Undone": "Deshecho", "Nothing to undo": "Nada que deshacer", "PIN copied": "PIN copiado",
    "The office updated your runs": "La oficina actualizó sus rutas", "Your access was changed by the office": "La oficina cambió su acceso",
    "Signed out of crew mode.": "Sesión del equipo cerrada.", "Signed out. View only.": "Sesión cerrada. Solo lectura.",
    "View only. Only the admin can change routes.": "Solo lectura. Solo el admin puede cambiar las rutas.",
    "⏱ Service started": "⏱ Servicio iniciado", "Couldn't read that photo": "No se pudo leer esa foto", "Searching…": "Buscando…",
    "Search failed. Check your connection.": "La búsqueda falló. Revise su conexión.", "This route has no mapped stops": "Esta ruta no tiene paradas en el mapa",
    "Close": "Cerrar", "▶ Start shift": "▶ Iniciar turno", "■ End your shift?": "■ ¿Terminar su turno?", "End shift": "Terminar turno", "Keep working": "Seguir trabajando",
    "Where you start and end your shift is saved to the office log.": "El lugar donde inicia y termina su turno se guarda en el registro de la oficina.", "Others": "Otros", "📤 Send sign-in to drivers (everyone or pick)": "📤 Enviar acceso a choferes (todos o elegir)", "📤 Send sign-in to others (everyone or pick)": "📤 Enviar acceso a otros (todos o elegir)", "💬 Send texts": "💬 Enviar mensajes", "Reset to standard": "Restablecer el estándar", "📇 Crew contacts": "📇 Contactos del equipo", "📊 Dashboard": "📊 Panel", "Crew contacts show up once the office assigns you routes.": "Los contactos aparecen cuando la oficina le asigna rutas.", "🎫 Others": "🎫 Otros", "＋ Add other": "＋ Agregar otro", "Skip": "Omitir", "Drivers & helpers: enter your PIN.": "Conductores y ayudantes: escriban su PIN.", "Your PIN": "Su PIN", "Can record work": "Puede registrar trabajo",
    "What can they do?": "¿Qué puede hacer?", "👀 View only": "👀 Solo ver", "✍️ View & record work": "✍️ Ver y registrar trabajo", "📤 Send sign-in": "📤 Enviar acceso", "Refills": "Recargas", "Salt refill": "Recarga de sal", "refills this shift": "recargas en este turno", "＋ Record a refill": "＋ Registrar una recarga", "− Undo last": "− Deshacer la última",
    "Each refill is saved to the office log with the time and your location.": "Cada recarga se guarda en el registro de la oficina con la hora y su ubicación.", "Salt refills this shift": "Recargas de sal en este turno", "4-digit PIN": "PIN de 4 dígitos", "Sign out (helper)": "Cerrar sesión (ayudante)", "👷 My helpers": "👷 Mis ayudantes", "＋ Add helper": "＋ Agregar ayudante",
    "Add & get PIN": "Agregar y obtener PIN", "Helper's phone number": "Teléfono del ayudante", "Name": "Nombre", "(optional)": "(opcional)", "Number not available. Try again.": "Número no disponible. Intente de nuevo.",
    "Type the helper's 10-digit phone number.": "Escriba el teléfono de 10 dígitos del ayudante.", "That person is already one of your helpers.": "Esa persona ya es uno de sus ayudantes.", "👷 Helpers": "👷 Ayudantes", "(tick who's with you today)": "(marque quién está con usted hoy)",
    "Each helper signs in on their own phone with their own PIN and sees your runs.": "Cada ayudante entra en su propio teléfono con su propio PIN y ve sus rutas.", "Loading helpers…": "Cargando ayudantes…",
    "Can record work": "Puede registrar trabajo", "(off = view only)": "(apagado = solo ver)", "(no PIN)": "(sin PIN)", "Couldn't load your helpers. Check your signal.": "No se pudieron cargar sus ayudantes. Revise su señal.", "Signing out…": "Cerrando sesión…", "Sign out?": "¿Cerrar sesión?", "Sign out": "Cerrar sesión", "No helpers yet.": "Todavía no hay ayudantes.",
    "Helper's first & last name": "Nombre y apellido del ayudante", "Phone (optional)": "Teléfono (opcional)", "Phone": "Teléfono", "📱 Phone": "📱 Teléfono", "💬 SMS texts this number straight from the office number. WhatsApp opens with the message filled in.": "💬 SMS envía el mensaje a este número directamente desde el número de la oficina. WhatsApp se abre con el mensaje ya escrito.", "Add a 10-digit phone number first.": "Primero agregue un número de teléfono de 10 dígitos.", "Back": "Atrás", "Yes": "Sí", "No": "No", "Done": "Hecho",
    // tooltips
    "Undo (Ctrl+Z)": "Deshacer (Ctrl+Z)", "Show or hide the map": "Mostrar u ocultar el mapa", "Draw lines between stops in order": "Dibujar líneas entre las paradas en orden",
    "Drag to resize the map": "Arrastre para cambiar el tamaño del mapa", "Take or upload a photo": "Tomar o subir una foto", "Mark done": "Marcar como hecha", "Start service": "Iniciar servicio", "Stop and record progress": "Detener y registrar avance", "Mark not done": "Marcar como no hecha",
    "Move up": "Subir", "Move down": "Bajar", "Zoom in": "Acercar", "Zoom out": "Alejar", "Layers": "Capas", "Open": "Abrir",
    "Hide on map": "Ocultar en el mapa", "Drag to reorder": "Arrastre para reordenar", "Reset bearing and pitch": "Volver al norte"
  };
  var P = [
    [/^Stop (\S+) of (\d+) · (\d+) done$/, "Parada $1 de $2 · $3 hechas"],
    [/^✓ Record Progress · Stop (.+)$/, "✓ Registrar avance · Parada $1"],
    [/^■ Stop · $/, "■ Detener · "], [/^■ End shift · $/, "■ Terminar turno · "], [/^■ Stop & record · $/, "■ Detener y registrar · "], [/^■ Stop #(\S+) · $/, "■ Detener #$1 · "],
    [/^Starting at stop (\S+), the property you selected$/, "Empezando en la parada $1, la propiedad que eligió"],
    [/^⏱ Service started at stop (\S+)(.*)$/, "⏱ Servicio iniciado en la parada $1$2"],
    [/^📍 Arrival at stop (\S+) recorded$/, "📍 Llegada a la parada $1 registrada"],
    [/^📷 Photo saved for stop (.+)$/, "📷 Foto guardada para la parada $1"],
    [/^Sent (\d+) updates? to the office log$/, "Se enviaron $1 registros a la oficina"],
    [/^Lists · (\d+) · (\d+) places$/, "Listas · $1 · $2 lugares"], [/^(\d+) places$/, "$1 lugares"], [/^(\d+) places · in your order$/i, "$1 lugares · en su orden"],
    [/^🕒 Routes last updated (.+)$/, "🕒 Rutas actualizadas el $1"],
    [/^Directions unavailable right now\. Stop (\S+) is (.+) away in a straight line\.$/, "Indicaciones no disponibles ahora. La parada $1 está a $2 en línea recta."],
    [/^Hi (.+), which truck are you in\? It's saved on this phone and added to each completed stop\.$/, "Hola $1, ¿en qué camión va? Se guarda en este teléfono y se agrega a cada parada completada."],
    [/^\(started (.+)\)\. Saving stops the timer\.$/, " (inició a las $1). Al guardar se detiene el cronómetro."],
    [/^run left ≈ (.+)$/, "faltan ≈ $1"], [/^(.+) · run left ≈ (.+)$/, "$1 · faltan ≈ $2"],
    [/^👷 Helper with (.+)$/, "👷 Ayudante con $1"], [/^Hi (.+)$/, "Hola $1"]
  ];
  // Spoken + written turn-by-turn directions
  var DIR = {"left": "a la izquierda", "right": "a la derecha", "slight left": "ligeramente a la izquierda", "slight right": "ligeramente a la derecha",
    "sharp left": "bruscamente a la izquierda", "sharp right": "bruscamente a la derecha", "straight": "derecho", "uturn": "en U"};
  var HEAD = {north: "norte", northeast: "noreste", east: "este", southeast: "sureste", south: "sur", southwest: "suroeste", west: "oeste", northwest: "noroeste"};
  var NAVP = [
    [/^In (.+?), (.+)$/, function(m, d, r){ return "En " + d + ", " + (tr(r) || r).replace(/^G/, "g").replace(/^C/, "c").replace(/^M/, "m").replace(/^T/, "t").replace(/^S/, "s").replace(/^D/, "d").replace(/^H/, "h").replace(/^A/, "a"); }],
    [/^Turn (sharp left|sharp right|slight left|slight right|left|right)( onto (.+))?$/, function(m, d, x, n){ return "Gire " + DIR[d] + (n ? " en " + n : ""); }],
    [/^Keep (left|right|slight left|slight right)( onto (.+))?$/, function(m, d, x, n){ return "Manténgase " + DIR[d] + (n ? " en " + n : ""); }],
    [/^Continue straight( onto (.+))?$/, function(m, x, n){ return "Siga derecho" + (n ? " en " + n : ""); }],
    [/^Continue( onto (.+))?$/, function(m, x, n){ return "Continúe" + (n ? " en " + n : ""); }],
    [/^Head (\w+)( on (.+))?$/, function(m, h, x, n){ return "Diríjase al " + (HEAD[h] || h) + (n ? " por " + n : ""); }],
    [/^Arrive at the stop(, on the (left|right))?$/, function(m, x, s){ return "Llegue a la parada" + (s ? ", " + DIR[s] : ""); }],
    [/^At the roundabout, take exit (\d+)( onto (.+))?$/, function(m, e, x, n){ return "En la glorieta, tome la salida " + e + (n ? " hacia " + n : ""); }],
    [/^Take the ramp( on the (left|right))?( onto (.+))?$/, function(m, x, s, y, n){ return "Tome la rampa" + (s ? " " + DIR[s] : "") + (n ? " hacia " + n : ""); }],
    [/^Take the exit( on the (left|right))?( onto (.+))?$/, function(m, x, s, y, n){ return "Tome la salida" + (s ? " " + DIR[s] : "") + (n ? " hacia " + n : ""); }],
    [/^Merge( onto (.+))?$/, function(m, x, n){ return "Incorpórese" + (n ? " a " + n : ""); }],
    [/^Make a U-turn( on (.+))?$/, function(m, x, n){ return "Dé vuelta en U" + (n ? " en " + n : ""); }],
    [/^Arrived at stop (\S+), (.+)$/, "Llegó a la parada $1, $2"], [/^Rerouting$/, "Recalculando la ruta"], [/^Route complete$/, "Ruta terminada"]
  ];
  function tr(t){
    if (!t) return null;
    if (Object.prototype.hasOwnProperty.call(D, t)) return D[t];
    for (var i = 0; i < P.length; i++) if (P[i][0].test(t)) return t.replace(P[i][0], P[i][1]);
    for (var j = 0; j < NAVP.length; j++) if (NAVP[j][0].test(t)) return t.replace(NAVP[j][0], NAVP[j][1]);
    return null;
  }
  window.__tr = function(t){ if (LANG !== "es") return t; var r = tr(String(t).trim()); return r == null ? t : r; };
  if (LANG !== "es") return;
  document.documentElement.lang = "es";
  function doText(n){
    var v = n.nodeValue, t = v.trim(); if (!t || !/[A-Za-z]/.test(t)) return;
    var r = tr(t); if (r != null && r !== t) n.nodeValue = v.replace(t, r);
  }
  function doEl(e){
    if (e.nodeType !== 1) return;
    if (e.tagName === "SCRIPT" || e.tagName === "STYLE" || e.tagName === "TEXTAREA") return;
    ["placeholder", "title"].forEach(function(a){ var v = e.getAttribute && e.getAttribute(a); if (v){ var r = tr(v.trim()); if (r != null && r !== v) e.setAttribute(a, r); } });
    var w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n;
    while ((n = w.nextNode())){
      if (n.nodeType === 3){ var p = n.parentNode; if (p && (p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.tagName === "TEXTAREA")) continue; doText(n); }
      else ["placeholder", "title"].forEach(function(a){ var v = n.getAttribute(a); if (v){ var r = tr(v.trim()); if (r != null && r !== v) n.setAttribute(a, r); } });
    }
  }
  var mo = new MutationObserver(function(list){
    list.forEach(function(m){
      if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") doEl(m.target);
      else m.addedNodes.forEach(function(n){ n.nodeType === 3 ? doText(n) : doEl(n); });
    });
  });
  function start(){ doEl(document.body); mo.observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title"]}); }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
