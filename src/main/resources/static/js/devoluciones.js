'use strict';

(() => {
    let admin = false;
    let seleccion = null;
    let guardando = false;
    let nombreEquipo = id => `#${id}`;
    let nombreUsuario = id => `#${id}`;
    let ultimosRegistros = [];

    const mostrarMensaje = (texto, tipo = 'info') => mostrarAlerta(porId('mensaje'), texto, tipo);

    function botonAccion(texto, clase, prestamo, accion) {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = `btn btn-sm ${clase} text-nowrap`;
        boton.textContent = texto;
        boton.setAttribute('aria-label', `${texto} del préstamo ${prestamo.id}`);
        boton.addEventListener('click', () => abrir(prestamo, accion));
        return boton;
    }

    // Botones de acción en la tabla según el estado del préstamo (solo ADMIN).
    function crearAcciones(prestamo) {
        if (prestamo.estado === 'APROBADO') {
            const grupo = document.createElement('div');
            grupo.className = 'd-flex flex-wrap gap-2';
            grupo.append(
                botonAccion('Registrar entrega', 'btn-outline-primary', prestamo, 'entregar'),
                botonAccion('Anular', 'btn-outline-danger', prestamo, 'anular')
            );
            return grupo;
        }
        if (prestamo.estado === 'ENTREGADO') {
            return botonAccion('Registrar devolución', 'btn-outline-primary', prestamo, 'devolver');
        }
        if (tieneIncidenciaAbierta(prestamo)) {
            return botonAccion('Resolver incidencia', 'btn-outline-danger', prestamo, 'incidencia');
        }
        return null;
    }

    // Tabla de historial y botones de acción por estado (entregar, anular, devolver, incidencia).
    function dibujarFilas(pagina) {
        const registros = porId('registros');
        registros.replaceChildren();
        for (const prestamo of pagina) {
            const fila = document.createElement('tr');
            crearCelda(fila, `#${prestamo.id}`);
            crearCelda(fila, nombreEquipo(prestamo.equipoId));
            if (admin) crearCelda(fila, nombreUsuario(prestamo.usuarioId));
            crearCelda(fila, null).replaceChildren(etiquetaEstadoPrestamo(prestamo));
            crearCelda(fila, formatearFecha(prestamo.fechaSolicitud));
            crearCelda(fila, formatearFecha(prestamo.fechaEntrega));
            const limiteCelda = crearCelda(fila, textoLimite(prestamo));
            if (estaVencido(prestamo)) limiteCelda.className = 'text-danger fw-semibold';
            crearCelda(fila, formatearFecha(prestamo.fechaDevolucion));
            crearCelda(fila, null).replaceChildren(observacionesPrestamo(prestamo));
            if (admin) {
                const celdaAcciones = crearCelda(fila, '—');
                const contenido = crearAcciones(prestamo);
                if (contenido) celdaAcciones.replaceChildren(contenido);
            }
            registros.append(fila);
        }
    }

    const paginador = crearPaginador(porId('paginador'), dibujarFilas);

    function hayFiltros() {
        return Boolean(porId('textoBusqueda').value.trim() || porId('desde').value
            || porId('hasta').value || porId('soloVencidos').checked);
    }

    // Filtra en el navegador los préstamos ya cargados: texto (equipo, código o usuario), fechas y vencidos.
    function filtrar(registros) {
        const texto = normalizarTexto(porId('textoBusqueda').value.trim());
        const desde = porId('desde').value ? new Date(`${porId('desde').value}T00:00:00`) : null;
        const hasta = porId('hasta').value ? new Date(`${porId('hasta').value}T23:59:59.999`) : null;
        const soloVencidos = porId('soloVencidos').checked;

        return registros.filter(prestamo => {
            if (texto) {
                const resumen = normalizarTexto(
                    `#${prestamo.id} ${nombreEquipo(prestamo.equipoId)} ${admin ? nombreUsuario(prestamo.usuarioId) : ''}`
                );
                if (!resumen.includes(texto)) return false;
            }
            const solicitada = new Date(prestamo.fechaSolicitud);
            if (desde && solicitada < desde) return false;
            if (hasta && solicitada > hasta) return false;
            return !soloVencidos || estaVencido(prestamo);
        });
    }

    function refrescarTabla(reiniciar = true) {
        const visibles = filtrar(ultimosRegistros);
        paginador.mostrar(visibles, reiniciar);
        porId('vacio').textContent = hayFiltros()
            ? 'Ningún préstamo coincide con los filtros.'
            : 'No hay préstamos para el estado seleccionado.';
        porId('vacio').hidden = visibles.length !== 0;
    }

    // El usuario ve siempre sus incidencias abiertas, aunque filtre la tabla por otro estado.
    async function actualizarAlertaUsuario(estado, registros) {
        const contenedor = porId('alertaIncidencias');
        contenedor.replaceChildren();
        if (admin) return;
        const devueltos = estado && estado !== 'DEVUELTO'
            ? await obtenerJson('/api/historial/mio?estado=DEVUELTO')
            : registros;
        const aviso = avisoIncidencias(devueltos, nombreEquipo);
        if (aviso) contenedor.append(aviso);
    }

    // Carga el historial desde la API y actualiza nombres de equipos/usuarios y alertas.
    async function cargar(aviso = '', reiniciar = true) {
        const boton = porId('filtros').querySelector('button[type="submit"]');
        boton.disabled = true;
        porId('contenido').setAttribute('aria-busy', 'true');
        porId('registros').replaceChildren();
        porId('vacio').hidden = true;
        if (aviso) mostrarMensaje(aviso, 'success');
        else ocultarAlerta(porId('mensaje'));

        try {
            const base = admin ? '/api/prestamos' : '/api/historial/mio';
            const estado = porId('estado').value;
            const registros = await obtenerJson(base + (estado ? `?estado=${encodeURIComponent(estado)}` : ''));
            nombreEquipo = await cargarNombresEquipos(admin);
            if (admin) nombreUsuario = await cargarNombresUsuarios();
            ultimosRegistros = registros;
            refrescarTabla(reiniciar);
            await actualizarAlertaUsuario(estado, registros);
        } catch (error) {
            mostrarMensaje(
                aviso ? `${aviso} No se pudo actualizar el historial: ${error.message}` : error.message,
                'danger'
            );
        } finally {
            boton.disabled = false;
            porId('contenido').setAttribute('aria-busy', 'false');
        }
    }

    const AYUDA_CONDICION = {
        BUEN_ESTADO: 'El equipo volverá a estar disponible.',
        CON_DETALLES: 'El equipo sigue disponible. El usuario verá un aviso para acercarse a la administración.',
        DANADO: 'El equipo queda fuera del catálogo hasta que lo marques como reparado o lo des de baja. El usuario verá un aviso.'
    };

    function actualizarCondicion() {
        const condicion = porId('condicion').value;
        porId('observacion-etiqueta').textContent = condicion === 'BUEN_ESTADO'
            ? 'Observación (opcional)' : 'Observación (obligatoria)';
        porId('condicion-ayuda').textContent = AYUDA_CONDICION[condicion];
    }

    const TITULOS_OPERACION = {
        entregar: 'Registrar entrega',
        devolver: 'Registrar devolución',
        anular: 'Anular préstamo',
        incidencia: 'Resolver incidencia'
    };

    // Modal único de operaciones (entrega, devolución, anulación e incidencia).
    function configurarModalPorAccion(prestamo, accion) {
        const equipo = nombreEquipo(prestamo.equipoId);
        if (accion === 'entregar') {
            asignarPlazoEnCampos(porId('plazoValor'), porId('plazoUnidad'), prestamo.plazoHoras ?? PLAZO_DEFECTO_HORAS);
            porId('operacion-detalle').textContent = `Préstamo #${prestamo.id} · Equipo ${equipo}. Confirma que entregaste el equipo al usuario.`;
            porId('observacion-etiqueta').textContent = 'Estado del equipo al entregar (opcional)';
            porId('observacion').placeholder = 'Ej. Con un rayón en la tapa';
            porId('observacion-ayuda').textContent = 'Máximo 300 caracteres. Queda registrado para comparar al devolverlo.';
            return;
        }
        if (accion === 'devolver') {
            porId('operacion-detalle').textContent = `Préstamo #${prestamo.id} · Equipo ${equipo}. Confirma que recibiste el equipo e indica en qué estado volvió.`;
            porId('observacion').placeholder = 'Ej. Pantalla rota en una esquina';
            porId('observacion-ayuda').textContent = 'Máximo 300 caracteres. No se registran cobros.';
            actualizarCondicion();
            return;
        }
        if (accion === 'anular') {
            porId('operacion-detalle').textContent = `Préstamo #${prestamo.id} · Equipo ${equipo} aprobado y aún sin entregar. Si el usuario no fue por el equipo, anúlalo para liberarlo.`;
            porId('observacion-etiqueta').textContent = 'Motivo (opcional)';
            porId('observacion').placeholder = 'Ej. No fue a recogerlo';
            porId('observacion-ayuda').textContent = 'Máximo 300 caracteres. El equipo vuelve al catálogo y el usuario ve el motivo.';
            return;
        }
        porId('operacion-detalle').textContent = `Préstamo #${prestamo.id} · Equipo ${equipo} devuelto como «${TEXTO_CONDICION[prestamo.condicionDevolucion]}»: «${prestamo.observacion}».`
            + (prestamo.enMantenimiento === true ? ' Está en mantenimiento. ' : ' ')
            + 'Elige cómo resolver la incidencia.';
        porId('resolucion').replaceChildren(
            ...opcionesResolucion(prestamo).map(valor => new Option(TEXTO_RESOLUCION[valor], valor))
        );
    }

    function abrir(prestamo, accion) {
        seleccion = { id: prestamo.id, accion };
        porId('operacion-titulo').textContent = TITULOS_OPERACION[accion];
        porId('plazo-campo').hidden = accion !== 'entregar';
        porId('condicion-campo').hidden = accion !== 'devolver';
        porId('observacion-campo').hidden = accion === 'incidencia';
        porId('resolucion-campo').hidden = accion !== 'incidencia';
        porId('observacion').value = '';
        porId('condicion').value = 'BUEN_ESTADO';
        porId('operacion-error').textContent = '';
        porId('confirmar').textContent = accion === 'anular' ? 'Anular préstamo' : 'Confirmar';
        porId('confirmar').className = `btn ${accion === 'anular' ? 'btn-danger' : 'btn-primary'}`;

        configurarModalPorAccion(prestamo, accion);
        porId('operacion').showModal();
    }

    // Arma ruta y cuerpo JSON según la operación elegida; devuelve { error } si falta un dato.
    function construirPeticion() {
        const { id, accion } = seleccion;
        const observacion = porId('observacion').value;
        if (accion === 'entregar') {
            const plazoHoras = leerPlazoEnHoras(porId('plazoValor'), porId('plazoUnidad'));
            if (plazoHoras === null) {
                return { error: 'El plazo debe estar entre 1 hora y 30 días.' };
            }
            return { ruta: `/api/prestamos/${id}/entregar`, cuerpo: { observacion, plazoHoras } };
        }
        if (accion === 'anular') {
            return { ruta: `/api/prestamos/${id}/anular`, cuerpo: { motivo: observacion } };
        }
        if (accion === 'devolver') {
            const condicion = porId('condicion').value;
            if (condicion !== 'BUEN_ESTADO' && !observacion.trim()) {
                return { error: 'Describe el problema en la observación cuando el equipo vuelve con detalles o dañado.' };
            }
            return { ruta: `/api/prestamos/${id}/devolver`, cuerpo: { observacion, condicion } };
        }
        return { ruta: `/api/prestamos/${id}/incidencia`, cuerpo: { accion: porId('resolucion').value } };
    }

    function mensajeExitoOperacion(accion, peticion, resultado) {
        if (accion === 'entregar') {
            return `Entrega registrada. Plazo de devolución: ${formatearPlazo(peticion.cuerpo.plazoHoras)}.`;
        }
        if (accion === 'anular') {
            return 'Préstamo anulado. El equipo volvió al catálogo.';
        }
        if (accion === 'devolver') {
            if (resultado?.condicionDevolucion === 'DANADO') {
                return 'Devolución registrada. El equipo quedó fuera del catálogo y el usuario recibirá un aviso.';
            }
            if (resultado?.condicionDevolucion === 'CON_DETALLES') {
                return 'Devolución registrada. El usuario recibirá un aviso para acercarse a la administración.';
            }
            return 'Devolución registrada. El equipo está disponible.';
        }
        if (peticion.cuerpo.accion === 'MANTENIMIENTO') {
            return 'Equipo enviado a mantenimiento. La incidencia sigue abierta hasta que lo marques como reparado o lo des de baja.';
        }
        return 'Incidencia resuelta.';
    }

    porId('filtros').addEventListener('submit', evento => {
        evento.preventDefault();
        cargar();
    });
    porId('estado').addEventListener('change', () => cargar());
    for (const id of ['textoBusqueda', 'desde', 'hasta', 'soloVencidos']) {
        porId(id).addEventListener(id === 'textoBusqueda' ? 'input' : 'change', () => refrescarTabla());
    }
    porId('limpiar').addEventListener('click', () => {
        porId('textoBusqueda').value = '';
        porId('desde').value = '';
        porId('hasta').value = '';
        porId('soloVencidos').checked = false;
        refrescarTabla();
    });
    porId('condicion').addEventListener('change', actualizarCondicion);
    for (const atajo of document.querySelectorAll('#plazo-campo [data-horas]')) {
        atajo.addEventListener('click', () =>
            asignarPlazoEnCampos(porId('plazoValor'), porId('plazoUnidad'), Number(atajo.dataset.horas)));
    }
    porId('cancelar').addEventListener('click', () => porId('operacion').close());
    porId('operacion').addEventListener('cancel', evento => {
        if (guardando) evento.preventDefault();
    });
    porId('operacion-form').addEventListener('submit', async evento => {
        evento.preventDefault();
        if (guardando || !seleccion) return;
        const peticion = construirPeticion();
        if (peticion.error) {
            porId('operacion-error').textContent = peticion.error;
            return;
        }
        guardando = true;
        porId('confirmar').disabled = true;
        porId('cancelar').disabled = true;
        porId('operacion-error').textContent = 'Guardando…';
        try {
            const resultado = await enviarJson(peticion.ruta, 'PUT', peticion.cuerpo);
            const aviso = mensajeExitoOperacion(seleccion.accion, peticion, resultado);
            porId('operacion').close();
            await cargar(aviso, false);
        } catch (error) {
            porId('operacion-error').textContent = error.message;
        } finally {
            guardando = false;
            porId('confirmar').disabled = false;
            porId('cancelar').disabled = false;
        }
    });

    async function iniciar() {
        try {
            const sesion = await sesionActual;
            if (!sesion) return;
            admin = sesion.rol === 'ADMIN';
            if (!admin && sesion.rol !== 'USUARIO') throw new Error('La cuenta no tiene un rol válido.');
            porId('titulo').textContent = admin ? 'Entregas, devoluciones e historial' : 'Mi historial de préstamos';
            porId('ayuda').textContent = admin
                ? 'Entrega los préstamos aprobados y registra la devolución de los equipos recibidos.'
                : 'Consulta únicamente tus préstamos y las fechas de entrega y devolución.';
            porId('usuario-col').hidden = !admin;
            porId('acciones-col').hidden = !admin;
            porId('notaDevolucion').hidden = admin;
            porId('contenido').hidden = false;
            await cargar();
        } catch (error) {
            mostrarMensaje(error.message, 'danger');
        }
    }

    iniciar();
})();
