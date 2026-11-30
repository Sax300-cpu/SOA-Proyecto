'use strict';

// Pantalla de solicitudes propias (USUARIO): tabla paginada y aviso de incidencias abiertas.
(() => {
    let nombreEquipo = id => `#${id}`;

    // Carga las solicitudes del usuario y muestra alertas de incidencias abiertas.
    async function cargarHistorial() {
        try {
            const prestamos = await obtenerJson('/api/prestamos/mios');
            nombreEquipo = await cargarNombresEquipos();
            const aviso = avisoIncidencias(prestamos, nombreEquipo);
            porId('alertaIncidencias').replaceChildren(...(aviso ? [aviso] : []));
            paginador.mostrar([...prestamos].sort((a, b) => b.id - a.id));
        } catch (error) {
            mostrarAlerta(porId('errorHistorial'), `No se pudo cargar el historial: ${error.message}`, 'danger');
        }
    }

    function dibujarHistorial(pagina) {
        const tabla = porId('tablaHistorial');
        tabla.replaceChildren();
        if (pagina.length === 0) {
            agregarFilaVacia(tabla, 6, 'No tienes solicitudes.');
            return;
        }
        for (const prestamo of pagina) {
            const fila = document.createElement('tr');
            crearCelda(fila, prestamo.id);
            crearCelda(fila, nombreEquipo(prestamo.equipoId));
            crearCelda(fila, '').replaceChildren(etiquetaEstadoPrestamo(prestamo));
            crearCelda(fila, formatearFecha(prestamo.fechaSolicitud));
            const limiteCelda = crearCelda(fila, textoLimite(prestamo));
            if (estaVencido(prestamo)) limiteCelda.className = 'text-danger fw-semibold';
            crearCelda(fila, '').replaceChildren(observacionesPrestamo(prestamo));
            tabla.append(fila);
        }
    }

    const paginador = crearPaginador(porId('paginador'), dibujarHistorial);

    sesionActual.then(usuario => {
        if (usuario) cargarHistorial();
    });
})();
