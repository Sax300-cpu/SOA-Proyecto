'use strict';

// Utilidades compartidas entre las pantallas autenticadas: constantes, HTTP/CSRF, DOM, estados, catálogos y paginación.

const PLAZO_DEFECTO_HORAS = 72;
const PLAZO_MAXIMO_HORAS = 720;
const ESTADOS_PRESTAMO_ACTIVOS = new Set(['SOLICITADO', 'APROBADO', 'ENTREGADO']);

const TEXTO_CONDICION = {
    BUEN_ESTADO: 'Buen estado',
    CON_DETALLES: 'Con detalles',
    DANADO: 'Dañado'
};

// Cómo se puede resolver una incidencia (mismas reglas que el servidor).
const TEXTO_RESOLUCION = {
    ATENDIDA: 'Marcar como atendida: el equipo sigue disponible',
    MANTENIMIENTO: 'Enviar a mantenimiento: sale del catálogo y la incidencia sigue abierta',
    REPARADO: 'Equipo reparado: vuelve al catálogo',
    BAJA: 'Dar de baja: se desactiva el equipo'
};

// ---- Sesión HTTP y peticiones JSON ----

// Envuelve fetch() para incluir la cookie de sesión y redirigir al login si devuelve 401.
async function fetchConSesion(ruta, opciones = {}) {
    const respuesta = await fetch(ruta, { credentials: 'same-origin', ...opciones });
    if (respuesta.status === 401) {
        window.location.replace('/login.html');
        throw new Error('La sesión ha terminado.');
    }
    return respuesta;
}

function extraerMensajeError(respuesta, datos, respaldo) {
    if (respuesta.status === 403) {
        return 'No tienes permiso o la sesión cambió. Vuelve a iniciar sesión y reintenta.';
    }
    return datos?.error || datos?.detail || datos?.message || respaldo;
}

async function obtenerJson(ruta) {
    const respuesta = await fetchConSesion(ruta);
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
        throw new Error(extraerMensajeError(
            respuesta,
            datos,
            'No se pudo completar la operación. Actualiza e inténtalo de nuevo.'
        ));
    }
    return datos;
}

// Envía JSON con el token CSRF y devuelve la respuesta convertida; lanza Error con el mensaje del servidor.
async function enviarJson(ruta, metodo, cuerpo) {
    const csrf = await obtenerJson('/api/auth/csrf');
    const headers = { [csrf.headerName]: csrf.token };
    if (cuerpo !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    const respuesta = await fetchConSesion(ruta, {
        method: metodo,
        headers,
        ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) })
    });
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
        throw new Error(extraerMensajeError(
            respuesta,
            datos,
            'No se pudo completar la operación. Inténtalo de nuevo.'
        ));
    }
    return datos;
}

// ---- Ayudantes de DOM y formato ----

const porId = id => document.getElementById(id);

function formatearFecha(valor) {
    return valor ? new Date(valor).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

// Texto del plazo de préstamo: 2 -> "2 horas", 24 -> "1 día", 72 -> "3 días".
function formatearPlazo(horas) {
    if (!horas) return '—';
    if (horas % 24 === 0) {
        const dias = horas / 24;
        return `${dias} ${dias === 1 ? 'día' : 'días'}`;
    }
    return `${horas} ${horas === 1 ? 'hora' : 'horas'}`;
}

// Minúsculas y sin tildes, para comparar texto en los buscadores.
function normalizarTexto(texto) {
    return (texto ?? '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function crearCelda(fila, texto = '—') {
    const td = document.createElement('td');
    td.textContent = texto ?? '—';
    fila.append(td);
    return td;
}

function crearInsignia(color, texto) {
    const etiqueta = document.createElement('span');
    etiqueta.className = `badge rounded-pill ${color}`;
    etiqueta.textContent = texto ?? '—';
    return etiqueta;
}

function mostrarAlerta(elemento, texto, tipo = 'info') {
    elemento.textContent = texto;
    elemento.className = `alert alert-${tipo}`;
    elemento.hidden = false;
}

function ocultarAlerta(elemento) {
    elemento.hidden = true;
}

function agregarFilaVacia(tabla, columnas, texto) {
    const fila = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = columnas;
    td.className = 'text-center text-body-secondary py-4';
    td.textContent = texto;
    fila.append(td);
    tabla.append(fila);
}

// ---- Plazos en formularios ----

function asignarPlazoEnCampos(campoValor, campoUnidad, horas) {
    const enDias = horas % 24 === 0;
    campoValor.value = enDias ? horas / 24 : horas;
    campoUnidad.value = enDias ? '24' : '1';
}

function leerPlazoEnHoras(campoValor, campoUnidad) {
    const horas = Number(campoValor.value) * Number(campoUnidad.value);
    if (!Number.isInteger(horas) || horas < 1 || horas > PLAZO_MAXIMO_HORAS) {
        return null;
    }
    return horas;
}

// ---- Estados, vencimientos e incidencias ----

function etiquetaEstado(estado) {
    const colores = {
        SOLICITADO: 'text-bg-warning',
        APROBADO: 'text-bg-info',
        ENTREGADO: 'text-bg-primary',
        DEVUELTO: 'text-bg-success',
        RECHAZADO: 'text-bg-danger'
    };
    return crearInsignia(colores[estado] || 'text-bg-secondary', estado);
}

// Indica si un préstamo entregado ya superó su fecha límite de devolución.
function estaVencido(prestamo) {
    return prestamo?.estado === 'ENTREGADO'
        && Boolean(prestamo.fechaLimite)
        && new Date(prestamo.fechaLimite) < new Date();
}

// Una devolución con detalles o daños deja una incidencia abierta hasta que el administrador la resuelve.
function tieneIncidenciaAbierta(prestamo) {
    return prestamo?.estado === 'DEVUELTO'
        && ['CON_DETALLES', 'DANADO'].includes(prestamo.condicionDevolucion)
        && prestamo.incidenciaAtendida !== true;
}

// Devuelve la insignia de estado del préstamo y agrega "Vencido" en rojo y la condición del equipo cuando corresponde.
function etiquetaEstadoPrestamo(prestamo) {
    const base = etiquetaEstado(prestamo?.estado);
    const extras = [];
    if (estaVencido(prestamo)) {
        extras.push(['text-bg-danger', 'Vencido']);
    }
    if (prestamo?.estado === 'DEVUELTO' && ['CON_DETALLES', 'DANADO'].includes(prestamo.condicionDevolucion)) {
        const color = prestamo.condicionDevolucion === 'DANADO' ? 'text-bg-danger' : 'text-bg-warning';
        extras.push([color, TEXTO_CONDICION[prestamo.condicionDevolucion]]);
        if (prestamo.incidenciaAtendida === true) {
            extras.push(['text-bg-secondary', 'Atendida']);
        } else if (prestamo.enMantenimiento === true) {
            extras.push(['text-bg-info', 'En mantenimiento']);
        }
    }
    if (extras.length === 0) return base;

    const grupo = document.createElement('span');
    grupo.className = 'd-inline-flex flex-wrap gap-1 align-items-center';
    grupo.append(base);
    for (const [color, texto] of extras) {
        grupo.append(crearInsignia(color, texto));
    }
    return grupo;
}

// Celda de observaciones: muestra lo anotado al entregar y al devolver el equipo.
function observacionesPrestamo(prestamo) {
    const contenedor = document.createElement('span');
    const rotuloFinal = prestamo?.estado === 'RECHAZADO' ? 'Motivo' : 'Devolución';
    const lineas = [['Entrega', prestamo?.observacionEntrega], [rotuloFinal, prestamo?.observacion]];
    for (const [titulo, texto] of lineas) {
        if (!texto) continue;
        const linea = document.createElement('div');
        const rotulo = document.createElement('span');
        rotulo.className = 'text-body-secondary';
        rotulo.textContent = `${titulo}: `;
        linea.append(rotulo, document.createTextNode(texto));
        contenedor.append(linea);
    }
    if (!contenedor.hasChildNodes()) contenedor.textContent = '—';
    return contenedor;
}

// Alerta para el usuario con los equipos devueltos con detalles o daños que el administrador aún no resuelve.
function avisoIncidencias(prestamos, nombreEquipo) {
    const abiertas = prestamos.filter(tieneIncidenciaAbierta);
    if (abiertas.length === 0) return null;

    const hayDanados = abiertas.some(p => p.condicionDevolucion === 'DANADO');
    const aviso = document.createElement('div');
    aviso.className = `alert ${hayDanados ? 'alert-danger' : 'alert-warning'}`;
    aviso.setAttribute('role', 'alert');

    const titulo = document.createElement('strong');
    titulo.textContent = abiertas.length === 1
        ? 'El administrador dejó una observación sobre un equipo que devolviste. '
        : `El administrador dejó observaciones sobre ${abiertas.length} equipos que devolviste. `;
    aviso.append(titulo, document.createTextNode('Acércate a la administración para revisarlo.'));

    const lista = document.createElement('ul');
    lista.className = 'mb-0 mt-2';
    for (const p of abiertas) {
        const item = document.createElement('li');
        item.textContent = `${nombreEquipo(p.equipoId)} · ${TEXTO_CONDICION[p.condicionDevolucion]}: «${p.observacion}»`
            + (p.enMantenimiento === true ? ' (en mantenimiento)' : '');
        lista.append(item);
    }
    aviso.append(lista);
    return aviso;
}

// Texto de la columna «Fecha límite»: la fecha una vez entregado, o el plazo aprobado antes de la entrega.
function textoLimite(prestamo) {
    if (prestamo?.fechaLimite) {
        return formatearFecha(prestamo.fechaLimite);
    }
    if (prestamo?.estado === 'APROBADO' && prestamo.plazoHoras) {
        return `${formatearPlazo(prestamo.plazoHoras)} desde la entrega`;
    }
    return '—';
}

function opcionesResolucion(prestamo) {
    if (prestamo.enMantenimiento === true) return ['REPARADO', 'BAJA'];
    if (prestamo.condicionDevolucion === 'DANADO') return ['REPARADO', 'MANTENIMIENTO', 'BAJA'];
    return ['ATENDIDA', 'MANTENIMIENTO', 'BAJA'];
}

// ---- Catálogos de nombres ----

// Carga los equipos y devuelve un Map id -> equipo. Con incluirDesactivados (solo ADMIN) también los inactivos.
async function cargarCatalogo(incluirDesactivados = false) {
    const catalogo = new Map();
    const rutas = ['/api/equipos?disponibles=false'];
    if (incluirDesactivados) rutas.push('/api/equipos/desactivados');
    for (const ruta of rutas) {
        try {
            const respuesta = await fetch(ruta, { credentials: 'same-origin' });
            if (respuesta.ok) {
                for (const equipo of await respuesta.json()) {
                    catalogo.set(equipo.id, equipo);
                }
            }
        } catch {
            // Si falla, se muestra el id como respaldo.
        }
    }
    return catalogo;
}

// Dado un catálogo (Map id -> equipo), devuelve una función id -> "CÓDIGO · Nombre" (o "#id" si no está).
function nombrarEquipos(catalogo) {
    return id => {
        const equipo = catalogo.get(id);
        if (!equipo) return `#${id}`;
        return equipo.codigo ? `${equipo.codigo} · ${equipo.nombre}` : equipo.nombre;
    };
}

async function cargarNombresEquipos(incluirDesactivados = false) {
    return nombrarEquipos(await cargarCatalogo(incluirDesactivados));
}

// Solo para el ADMIN: devuelve una función id -> "Nombre (usuario)" (o "#id" si no se pudo cargar).
async function cargarNombresUsuarios() {
    const nombres = new Map();
    try {
        const respuesta = await fetch('/api/usuarios', { credentials: 'same-origin' });
        if (respuesta.ok) {
            for (const usuario of await respuesta.json()) {
                nombres.set(usuario.id, `${usuario.nombre} (${usuario.username})`);
            }
        }
    } catch {
        // Si falla, se muestra el id como respaldo.
    }
    return id => nombres.get(id) ?? `#${id}`;
}

// ---- Paginación de tablas (cambiar porPagina = 10 aquí afecta todas las tablas) ----

// Pagina una lista en memoria y dibuja una botonera debajo de la tabla.
function crearPaginador(contenedor, dibujarPagina, porPagina = 10) {
    let items = [];
    let pagina = 1;

    function totalPaginas() {
        return Math.max(1, Math.ceil(items.length / porPagina));
    }

    function boton(texto, destino, { activo = false, deshabilitado = false, etiqueta } = {}) {
        const li = document.createElement('li');
        li.className = `page-item${activo ? ' active' : ''}${deshabilitado ? ' disabled' : ''}`;
        const enlace = document.createElement('button');
        enlace.type = 'button';
        enlace.className = 'page-link';
        enlace.textContent = texto;
        if (etiqueta) enlace.setAttribute('aria-label', etiqueta);
        if (activo) enlace.setAttribute('aria-current', 'page');
        enlace.disabled = deshabilitado;
        if (deshabilitado) enlace.dataset.fijoDeshabilitado = 'true';
        enlace.addEventListener('click', () => {
            pagina = destino;
            dibujar();
        });
        li.append(enlace);
        return li;
    }

    function crearHueco() {
        const li = document.createElement('li');
        li.className = 'page-item disabled';
        const span = document.createElement('span');
        span.className = 'page-link';
        span.textContent = '…';
        li.append(span);
        return li;
    }

    function numerosVisibles(total) {
        const mostrar = new Set([1, total, pagina - 1, pagina, pagina + 1]);
        const numeros = [...mostrar].filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
        const salida = [];
        numeros.forEach((n, i) => {
            if (i > 0 && n - numeros[i - 1] > 1) salida.push('…');
            salida.push(n);
        });
        return salida;
    }

    function dibujar() {
        const total = totalPaginas();
        pagina = Math.min(Math.max(pagina, 1), total);
        const inicio = (pagina - 1) * porPagina;
        dibujarPagina(items.slice(inicio, inicio + porPagina));
        contenedor.replaceChildren();
        if (items.length <= porPagina) return;

        const resumen = document.createElement('span');
        resumen.className = 'text-body-secondary small';
        resumen.textContent = `Mostrando ${inicio + 1}–${Math.min(inicio + porPagina, items.length)} de ${items.length}`;

        const nav = document.createElement('nav');
        nav.setAttribute('aria-label', 'Paginación de la tabla');
        const lista = document.createElement('ul');
        lista.className = 'pagination pagination-sm mb-0';
        lista.append(boton('Anterior', pagina - 1, { deshabilitado: pagina === 1, etiqueta: 'Página anterior' }));
        for (const n of numerosVisibles(total)) {
            lista.append(n === '…'
                ? crearHueco()
                : boton(String(n), n, { activo: n === pagina, etiqueta: `Página ${n}` }));
        }
        lista.append(boton('Siguiente', pagina + 1, { deshabilitado: pagina === total, etiqueta: 'Página siguiente' }));
        nav.append(lista);
        contenedor.append(resumen, nav);
    }

    return {
        mostrar(nuevos, reiniciar = true) {
            items = nuevos;
            if (reiniciar) pagina = 1;
            dibujar();
        }
    };
}

// ---- Diálogo de plazo al aprobar (atajos de horas/días y tope de 720 h) ----

let ultimoPlazoAprobado = PLAZO_DEFECTO_HORAS;

// Devuelve una promesa con las horas elegidas (1 a 720) o null si cancela. El plazo empieza a contar al entregar.
function pedirPlazoAprobacion(detalle) {
    return new Promise(resolver => {
        let dialogo = porId('dialogoPlazo');
        if (!dialogo) {
            dialogo = document.createElement('dialog');
            dialogo.id = 'dialogoPlazo';
            dialogo.className = 'modal-dialogo';
            dialogo.setAttribute('aria-labelledby', 'tituloPlazo');
            dialogo.innerHTML = `
                <form novalidate>
                    <h2 id="tituloPlazo" class="h4 mb-2">Aprobar préstamo</h2>
                    <p class="detalle-plazo mb-3"></p>
                    <label for="plazoAprobValor" class="form-label">Plazo de devolución</label>
                    <div class="input-group">
                        <input id="plazoAprobValor" type="number" min="1" max="720" step="1" class="form-control" required>
                        <select id="plazoAprobUnidad" class="form-select flex-grow-0 w-auto" aria-label="Unidad del plazo">
                            <option value="1">horas</option>
                            <option value="24">días</option>
                        </select>
                    </div>
                    <div class="d-flex flex-wrap gap-2 mt-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-horas="2">2 h</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-horas="3">3 h</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-horas="24">1 día</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-horas="72">3 días</button>
                    </div>
                    <small class="text-body-secondary">El plazo empieza a contar cuando registres la entrega.</small>
                    <p class="error-plazo alert alert-danger py-2 mt-3 mb-0" role="alert" hidden></p>
                    <div class="d-flex flex-wrap justify-content-end gap-2 mt-3">
                        <button type="button" class="cancelar-plazo btn btn-outline-secondary">Cancelar</button>
                        <button type="submit" class="btn btn-primary">Aprobar</button>
                    </div>
                </form>`;
            document.body.append(dialogo);
        }

        const formulario = dialogo.querySelector('form');
        const valor = dialogo.querySelector('#plazoAprobValor');
        const unidad = dialogo.querySelector('#plazoAprobUnidad');
        const error = dialogo.querySelector('.error-plazo');
        dialogo.querySelector('.detalle-plazo').textContent = detalle;
        error.hidden = true;
        asignarPlazoEnCampos(valor, unidad, ultimoPlazoAprobado);

        const control = new AbortController();
        const { signal } = control;
        let elegido = null;

        formulario.addEventListener('submit', evento => {
            evento.preventDefault();
            const horas = leerPlazoEnHoras(valor, unidad);
            if (horas === null) {
                error.textContent = 'El plazo debe estar entre 1 hora y 30 días.';
                error.hidden = false;
                return;
            }
            elegido = horas;
            ultimoPlazoAprobado = horas;
            dialogo.close();
        }, { signal });

        dialogo.querySelector('.cancelar-plazo').addEventListener('click', () => dialogo.close(), { signal });
        for (const atajo of dialogo.querySelectorAll('[data-horas]')) {
            atajo.addEventListener('click', () => asignarPlazoEnCampos(valor, unidad, Number(atajo.dataset.horas)), { signal });
        }
        dialogo.addEventListener('close', () => {
            control.abort();
            resolver(elegido);
        }, { signal });

        dialogo.showModal();
        valor.focus();
    });
}
