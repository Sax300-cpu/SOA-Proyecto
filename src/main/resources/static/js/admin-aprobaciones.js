'use strict';

// Gestión de solicitudes pendientes (solo ADMIN): aprobar con plazo o rechazar.
(() => {
    let nombreEquipo = id => `#${id}`;
    let nombreUsuario = id => `#${id}`;
    let ocupado = false;

    const mostrarMensaje = (texto, tipo = 'danger') => mostrarAlerta(porId('mensaje'), texto, tipo);

    // Aprueba (pidiendo plazo) o rechaza una solicitud pendiente.
    async function cambiarEstado(prestamo, accion) {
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
        porId('tablaPendientes').querySelectorAll('button').forEach(b => {
            b.disabled = true;
        });
        try {
            await enviarJson(
                `/api/prestamos/${id}/${accion}`,
                'PUT',
                plazoHoras === null ? undefined : { plazoHoras }
            );
            mostrarMensaje(
                `Solicitud #${id} ${accion === 'aprobar' ? `aprobada con plazo de ${formatearPlazo(plazoHoras)}` : 'rechazada'} correctamente.`,
                'success'
            );
            await cargarPendientes(false);
        } catch (error) {
            mostrarMensaje(`No se pudo ${accion === 'aprobar' ? 'aprobar' : 'rechazar'} la solicitud: ${error.message}`);
        } finally {
            ocupado = false;
            porId('tablaPendientes').querySelectorAll('button').forEach(b => {
                b.disabled = false;
            });
        }
    }

    async function cargarPendientes(reiniciar = true) {
        try {
            const prestamos = await obtenerJson('/api/prestamos/pendientes');
            nombreEquipo = await cargarNombresEquipos();
            nombreUsuario = await cargarNombresUsuarios();
            paginador.mostrar(prestamos, reiniciar);
        } catch (error) {
            mostrarMensaje(`No se pudieron cargar las solicitudes pendientes: ${error.message}`);
        }
    }

    function dibujarPendientes(pagina) {
        const tabla = porId('tablaPendientes');
        tabla.replaceChildren();
        if (pagina.length === 0) {
            agregarFilaVacia(tabla, 5, 'No hay solicitudes pendientes.');
            return;
        }
        for (const prestamo of pagina) {
            const fila = document.createElement('tr');
            crearCelda(fila, prestamo.id);
            crearCelda(fila, nombreUsuario(prestamo.usuarioId));
            crearCelda(fila, nombreEquipo(prestamo.equipoId));
            crearCelda(fila, formatearFecha(prestamo.fechaSolicitud));

            const acciones = document.createElement('td');
            const aprobar = document.createElement('button');
            aprobar.type = 'button';
            aprobar.className = 'btn btn-success btn-sm me-2';
            aprobar.textContent = 'Aprobar';
            aprobar.addEventListener('click', () => cambiarEstado(prestamo, 'aprobar'));

            const rechazar = document.createElement('button');
            rechazar.type = 'button';
            rechazar.className = 'btn btn-danger btn-sm';
            rechazar.textContent = 'Rechazar';
            rechazar.addEventListener('click', () => cambiarEstado(prestamo, 'rechazar'));

            acciones.append(aprobar, rechazar);
            fila.append(acciones);
            tabla.append(fila);
        }
    }

    const paginador = crearPaginador(porId('paginador'), dibujarPendientes);

    sesionActual.then(usuario => {
        if (usuario) cargarPendientes();
    });
})();
