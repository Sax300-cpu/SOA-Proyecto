'use strict';

// Página de incidencias (solo ADMIN): equipos devueltos con detalles o daños y su resolución.
(() => {
    let nombreEquipo = id => `#${id}`;
    let nombreUsuario = id => `#${id}`;
    let incidencias = [];
    let seleccion = null;
    let guardando = false;

    const mostrarMensaje = (texto, tipo = 'info') => mostrarAlerta(porId('mensaje'), texto, tipo);

    // Abierta, en mantenimiento o atendida, según los datos del préstamo.
    function estadoIncidencia(prestamo) {
        if (prestamo.incidenciaAtendida === true) return 'ATENDIDAS';
        return prestamo.enMantenimiento === true ? 'MANTENIMIENTO' : 'ABIERTAS';
    }

    function insigniaEstadoIncidencia(estado) {
        if (estado === 'ATENDIDAS') return crearInsignia('text-bg-secondary', 'Atendida');
        if (estado === 'MANTENIMIENTO') return crearInsignia('text-bg-info', 'En mantenimiento');
        return crearInsignia('text-bg-danger', 'Abierta');
    }

    // Tabla y filtros de incidencias (abiertas, en mantenimiento, atendidas).
    function dibujarFilas(pagina) {
        const registros = porId('registros');
        registros.replaceChildren();
        for (const p of pagina) {
            const fila = document.createElement('tr');
            crearCelda(fila, `#${p.id}`);
            crearCelda(fila, nombreEquipo(p.equipoId));
            crearCelda(fila, nombreUsuario(p.usuarioId));
            crearCelda(fila, null).replaceChildren(crearInsignia(
                p.condicionDevolucion === 'DANADO' ? 'text-bg-danger' : 'text-bg-warning',
                TEXTO_CONDICION[p.condicionDevolucion]
            ));
            crearCelda(fila, null).replaceChildren(observacionesPrestamo(p));
            crearCelda(fila, formatearFecha(p.fechaDevolucion));

            const estado = estadoIncidencia(p);
            crearCelda(fila, null).replaceChildren(insigniaEstadoIncidencia(estado));

            const acciones = crearCelda(fila, '—');
            if (estado !== 'ATENDIDAS') {
                const boton = document.createElement('button');
                boton.type = 'button';
                boton.className = 'btn btn-sm btn-outline-danger text-nowrap';
                boton.textContent = 'Resolver incidencia';
                boton.setAttribute('aria-label', `Resolver la incidencia del préstamo ${p.id}`);
                boton.addEventListener('click', () => abrir(p));
                acciones.replaceChildren(boton);
            }
            registros.append(fila);
        }
    }

    const paginador = crearPaginador(porId('paginador'), dibujarFilas);

    function refrescar(reiniciar = true) {
        const filtro = porId('estadoIncidencia').value;
        const texto = normalizarTexto(porId('textoBusqueda').value.trim());
        const visibles = incidencias.filter(p => {
            if (filtro !== 'TODAS' && estadoIncidencia(p) !== filtro) return false;
            if (!texto) return true;
            return normalizarTexto(`#${p.id} ${nombreEquipo(p.equipoId)} ${nombreUsuario(p.usuarioId)} ${p.observacion ?? ''}`).includes(texto);
        });
        paginador.mostrar(visibles, reiniciar);
        porId('vacio').hidden = visibles.length !== 0;
    }

    async function cargar(aviso = '', reiniciar = true) {
        if (aviso) mostrarMensaje(aviso, 'success');
        else ocultarAlerta(porId('mensaje'));

        try {
            const devueltos = await obtenerJson('/api/prestamos?estado=DEVUELTO');
            incidencias = devueltos
                .filter(p => ['CON_DETALLES', 'DANADO'].includes(p.condicionDevolucion))
                .sort((a, b) => b.id - a.id);
            nombreEquipo = await cargarNombresEquipos(true);
            nombreUsuario = await cargarNombresUsuarios();
            refrescar(reiniciar);
        } catch (error) {
            mostrarMensaje(`No se pudieron cargar las incidencias: ${error.message}`, 'danger');
        }
    }

    // Modal de resolución de incidencia (ATENDIDA, MANTENIMIENTO, REPARADO, BAJA).
    function abrir(p) {
        seleccion = p;
        porId('detalleResolver').textContent = `Préstamo #${p.id} · Equipo ${nombreEquipo(p.equipoId)} devuelto como «${TEXTO_CONDICION[p.condicionDevolucion]}»: «${p.observacion}».`
            + (p.enMantenimiento === true ? ' Está en mantenimiento.' : '');
        porId('resolucion').replaceChildren(
            ...opcionesResolucion(p).map(valor => new Option(TEXTO_RESOLUCION[valor], valor))
        );
        ocultarAlerta(porId('errorResolver'));
        porId('modalResolver').showModal();
    }

    porId('filtros').addEventListener('submit', evento => {
        evento.preventDefault();
        cargar();
    });
    porId('estadoIncidencia').addEventListener('change', () => refrescar());
    porId('textoBusqueda').addEventListener('input', () => refrescar());
    porId('cancelarResolver').addEventListener('click', () => porId('modalResolver').close());
    porId('modalResolver').addEventListener('cancel', evento => {
        if (guardando) evento.preventDefault();
    });
    porId('formResolver').addEventListener('submit', async evento => {
        evento.preventDefault();
        if (guardando || !seleccion) return;
        guardando = true;
        porId('confirmarResolver').disabled = true;
        porId('cancelarResolver').disabled = true;
        ocultarAlerta(porId('errorResolver'));
        const accion = porId('resolucion').value;
        try {
            await enviarJson(`/api/prestamos/${seleccion.id}/incidencia`, 'PUT', { accion });
            porId('modalResolver').close();
            await cargar(accion === 'MANTENIMIENTO'
                ? 'Equipo enviado a mantenimiento. La incidencia sigue abierta hasta que lo marques como reparado o lo des de baja.'
                : 'Incidencia resuelta.', false);
        } catch (error) {
            porId('errorResolver').textContent = error.message;
            porId('errorResolver').hidden = false;
        } finally {
            guardando = false;
            porId('confirmarResolver').disabled = false;
            porId('cancelarResolver').disabled = false;
        }
    });

    sesionActual.then(usuario => {
        if (usuario) cargar();
    });
})();
