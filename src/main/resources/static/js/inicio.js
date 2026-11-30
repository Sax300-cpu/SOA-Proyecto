'use strict';

// Panel principal (index.html): resumen y acciones rápidas según el rol (ADMIN / USUARIO).
(() => {
    let nombreEquipo = id => `#${id}`;
    let nombreUsuario = id => `#${id}`;
    let ocupado = false;

    function tarjetaResumen({ icono, valor, etiqueta, enlace, ancho = 'col-6 col-lg-3' }) {
        const columna = document.createElement('div');
        columna.className = ancho;
        const tarjeta = document.createElement(enlace ? 'a' : 'div');
        tarjeta.className = 'card tarjeta-menu tarjeta-resumen h-100 shadow-sm text-decoration-none text-body';
        if (enlace) tarjeta.href = enlace;
        tarjeta.innerHTML = `
            <div class="card-body d-flex align-items-center gap-3">
                <div class="icono-tarjeta mb-0"><i class="bi ${icono}"></i></div>
                <div>
                    <div class="numero-resumen"></div>
                    <div class="text-body-secondary small etiqueta-resumen"></div>
                </div>
            </div>`;
        tarjeta.querySelector('.numero-resumen').textContent = valor;
        tarjeta.querySelector('.etiqueta-resumen').textContent = etiqueta;
        columna.append(tarjeta);
        return columna;
    }

    // Aprueba (pidiendo plazo) o rechaza una solicitud directo desde el panel.
    async function resolverSolicitud(prestamo, accion) {
        if (ocupado) return;
        const id = prestamo.id;
        let plazoHoras = null;
        if (accion === 'aprobar') {
            plazoHoras = await pedirPlazoAprobacion(
                `Préstamo #${id} · ${nombreEquipo(prestamo.equipoId)} para ${nombreUsuario(prestamo.usuarioId)}.`
            );
            if (plazoHoras === null) return;
        }
        ocupado = true;
        document.querySelectorAll('#listaPendientes button').forEach(b => {
            b.disabled = true;
        });
        try {
            await enviarJson(
                `/api/prestamos/${id}/${accion}`,
                'PUT',
                plazoHoras === null ? undefined : { plazoHoras }
            );
            ocultarAlerta(porId('aviso'));
        } catch (error) {
            mostrarAlerta(porId('aviso'), error.message, 'danger');
        } finally {
            ocupado = false;
            await cargarAdmin();
        }
    }

    function actualizarAlertaVencidos(vencidos) {
        const alerta = porId('alertaVencidos');
        if (vencidos <= 0) {
            alerta.hidden = true;
            return;
        }
        alerta.replaceChildren();
        const texto = document.createTextNode(
            `Hay ${vencidos} préstamo${vencidos === 1 ? '' : 's'} entregado${vencidos === 1 ? '' : 's'} con plazo vencido. `
        );
        const enlace = document.createElement('a');
        enlace.href = '/devoluciones.html';
        enlace.className = 'alert-link';
        enlace.textContent = 'Revisar en Historial';
        alerta.append(texto, enlace);
        alerta.hidden = false;
    }

    // Carga el resumen, vencidos y top 5 pendientes del administrador.
    async function cargarAdmin() {
        const [equipos, pendientes, entregados, aprobados, devueltos] = await Promise.all([
            obtenerJson('/api/equipos?disponibles=false'),
            obtenerJson('/api/prestamos/pendientes'),
            obtenerJson('/api/prestamos?estado=ENTREGADO'),
            obtenerJson('/api/prestamos?estado=APROBADO'),
            obtenerJson('/api/prestamos?estado=DEVUELTO')
        ]);
        nombreEquipo = nombrarEquipos(new Map(equipos.map(e => [e.id, e])));
        nombreUsuario = await cargarNombresUsuarios();

        const incidencias = devueltos.filter(tieneIncidenciaAbierta);
        const enMantenimiento = incidencias.filter(p => p.enMantenimiento === true).length;
        const disponibles = equipos.filter(e => e.disponible).length;
        const vencidos = entregados.filter(estaVencido).length;
        actualizarAlertaVencidos(vencidos);

        porId('resumen').replaceChildren(
            tarjetaResumen({
                icono: 'bi-pc-display', valor: `${disponibles} / ${equipos.length}`,
                etiqueta: 'Equipos disponibles', enlace: '/equipos.html', ancho: 'col-6 col-lg'
            }),
            tarjetaResumen({
                icono: 'bi-hourglass-split', valor: pendientes.length,
                etiqueta: 'Solicitudes pendientes', enlace: '/admin-aprobaciones.html', ancho: 'col-6 col-lg'
            }),
            tarjetaResumen({
                icono: 'bi-box-arrow-up-right', valor: aprobados.length,
                etiqueta: 'Aprobados por entregar', enlace: '/devoluciones.html', ancho: 'col-6 col-lg'
            }),
            tarjetaResumen({
                icono: 'bi-arrow-return-left', valor: entregados.length,
                etiqueta: vencidos > 0 ? `Entregados (${vencidos} vencido${vencidos === 1 ? '' : 's'})` : 'Entregados sin devolver',
                enlace: '/devoluciones.html', ancho: 'col-6 col-lg'
            }),
            tarjetaResumen({
                icono: 'bi-tools', valor: incidencias.length,
                etiqueta: enMantenimiento > 0 ? `Incidencias abiertas (${enMantenimiento} en mantenimiento)` : 'Incidencias abiertas',
                enlace: '/incidencias.html', ancho: 'col-6 col-lg'
            })
        );

        const tabla = porId('listaPendientes');
        tabla.replaceChildren();
        if (pendientes.length === 0) {
            agregarFilaVacia(tabla, 4, 'No hay solicitudes pendientes. ¡Todo al día!');
            return;
        }
        for (const prestamo of pendientes.slice(0, 5)) {
            const fila = document.createElement('tr');
            crearCelda(fila, nombreEquipo(prestamo.equipoId));
            crearCelda(fila, nombreUsuario(prestamo.usuarioId));
            crearCelda(fila, formatearFecha(prestamo.fechaSolicitud));
            const acciones = crearCelda(fila, '');
            const aprobar = document.createElement('button');
            aprobar.type = 'button';
            aprobar.className = 'btn btn-sm btn-success me-2';
            aprobar.textContent = 'Aprobar';
            aprobar.addEventListener('click', () => resolverSolicitud(prestamo, 'aprobar'));
            const rechazar = document.createElement('button');
            rechazar.type = 'button';
            rechazar.className = 'btn btn-sm btn-outline-danger';
            rechazar.textContent = 'Rechazar';
            rechazar.addEventListener('click', () => resolverSolicitud(prestamo, 'rechazar'));
            acciones.append(aprobar, rechazar);
            tabla.append(fila);
        }
        if (pendientes.length > 5) {
            agregarFilaVacia(tabla, 4, `y ${pendientes.length - 5} más… usa «Ver todas».`);
        }
    }

    // Carga el resumen, incidencias y 5 préstamos recientes del usuario.
    async function cargarUsuario() {
        const [equipos, mios] = await Promise.all([
            obtenerJson('/api/equipos?disponibles=true'),
            obtenerJson('/api/prestamos/mios')
        ]);
        // El listado de usuario solo trae equipos disponibles; cargamos el catálogo completo para nombrar los prestados.
        nombreEquipo = await cargarNombresEquipos();

        const aviso = avisoIncidencias(mios, nombreEquipo);
        porId('alertaIncidencias').replaceChildren(...(aviso ? [aviso] : []));

        const contar = estado => mios.filter(p => p.estado === estado).length;
        const vencidos = mios.filter(estaVencido).length;
        const tarjetaEnPoder = tarjetaResumen({
            icono: 'bi-laptop', valor: contar('ENTREGADO'),
            etiqueta: vencidos > 0 ? `En tu poder (${vencidos} vencido${vencidos === 1 ? '' : 's'})` : 'En tu poder',
            enlace: '/mis-solicitudes.html'
        });
        if (vencidos > 0) {
            tarjetaEnPoder.querySelector('.etiqueta-resumen').classList.add('text-danger', 'fw-semibold');
        }

        porId('resumen').replaceChildren(
            tarjetaResumen({
                icono: 'bi-pc-display', valor: equipos.length,
                etiqueta: 'Equipos disponibles', enlace: '/equipos.html'
            }),
            tarjetaResumen({
                icono: 'bi-hourglass-split', valor: contar('SOLICITADO'),
                etiqueta: 'Esperando aprobación', enlace: '/mis-solicitudes.html'
            }),
            tarjetaResumen({
                icono: 'bi-bag-check', valor: contar('APROBADO'),
                etiqueta: 'Listos para retirar', enlace: '/mis-solicitudes.html'
            }),
            tarjetaEnPoder
        );

        const tabla = porId('listaMios');
        tabla.replaceChildren();
        if (mios.length === 0) {
            agregarFilaVacia(tabla, 3, 'Aún no has solicitado equipos.');
            return;
        }
        const recientes = [...mios].sort((a, b) => b.id - a.id).slice(0, 5);
        for (const prestamo of recientes) {
            const fila = document.createElement('tr');
            crearCelda(fila, nombreEquipo(prestamo.equipoId));
            crearCelda(fila, '').append(etiquetaEstadoPrestamo(prestamo));
            crearCelda(fila, formatearFecha(prestamo.fechaSolicitud));
            tabla.append(fila);
        }
    }

    async function iniciar() {
        const usuario = await sesionActual;
        if (!usuario) return;
        const admin = usuario.rol === 'ADMIN';
        porId('titulo').textContent = `Hola, ${usuario.nombre}`;
        porId('ayuda').textContent = admin
            ? 'Este es el estado actual del catálogo y de los préstamos.'
            : 'Solicita equipos y consulta el estado de tus préstamos.';
        const rolHero = porId('rolHero');
        rolHero.textContent = admin ? 'Administrador' : 'Usuario';
        rolHero.hidden = false;
        try {
            if (admin) await cargarAdmin();
            else await cargarUsuario();
            porId('panelAdmin').hidden = !admin;
            porId('panelUsuario').hidden = admin;
            porId('contenido').hidden = false;
        } catch (error) {
            mostrarAlerta(porId('aviso'), error.message, 'danger');
        }
    }

    iniciar();
})();
