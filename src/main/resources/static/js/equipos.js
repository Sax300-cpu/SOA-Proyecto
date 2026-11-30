'use strict';

(() => {
    let administrador = false;
    let editando = null;
    let ocupado = false;
    let equipoElegido = null;
    let equipos = [];
    let busqueda = '';
    let prefijoManual = false;
    let equipoADesactivar = null;
    let equiposEnMantenimiento = new Set();
    let equiposDanados = new Set();
    let equiposSolicitados = new Set();

    const mostrarMensaje = (texto, tipo = 'danger') => mostrarAlerta(porId('mensaje'), texto, tipo);

    // Mismas reglas que el servidor: sin tildes ni símbolos, 3 primeras letras en mayúsculas.
    function sugerirPrefijo(nombre) {
        const letras = nombre.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
        return letras.length >= 3 ? letras.slice(0, 3) : '';
    }

    // Modales de equipo (alta/edición), baja lógica y solicitud de préstamo.
    function abrirModalEquipo(equipo = null) {
        editando = equipo ? equipo.id : null;
        porId('formEquipo').reset();
        porId('nombre').value = equipo?.nombre ?? '';
        porId('descripcion').value = equipo?.descripcion ?? '';
        // El prefijo solo se elige al registrar; al editar el código ya no cambia.
        prefijoManual = false;
        porId('prefijo').value = '';
        porId('grupoPrefijo').hidden = Boolean(equipo);
        porId('tituloFormulario').textContent = equipo ? `Editar equipo ${equipo.codigo ?? '#' + equipo.id}` : 'Registrar equipo';
        porId('guardar').textContent = equipo ? 'Guardar cambios' : 'Registrar';
        ocultarAlerta(porId('errorEquipo'));
        porId('modalEquipo').showModal();
        porId('nombre').focus();
    }

    function cerrarModalEquipo() {
        editando = null;
        porId('modalEquipo').close();
    }

    function abrirModalDesactivar(equipo) {
        equipoADesactivar = equipo;
        porId('textoDesactivar').textContent = `¿Desactivar «${equipo.nombre}»${equipo.codigo ? ` (${equipo.codigo})` : ''}?`;
        ocultarAlerta(porId('errorDesactivar'));
        porId('modalDesactivar').showModal();
    }

    function abrirModalSolicitud(equipo) {
        equipoElegido = equipo;
        porId('equipoSolicitud').textContent = equipo.codigo ? `${equipo.codigo} · ${equipo.nombre}` : equipo.nombre;
        porId('descripcionSolicitud').textContent = equipo.descripcion ?? '';
        ocultarAlerta(porId('errorSolicitud'));
        porId('solicitar').showModal();
    }

    async function accion(tarea) {
        if (ocupado) return;
        ocupado = true;
        document.querySelectorAll('main button').forEach(boton => {
            boton.disabled = true;
        });
        try {
            await tarea();
        } catch (error) {
            mostrarMensaje(error.message);
        } finally {
            ocupado = false;
            document.querySelectorAll('main button').forEach(boton => {
                if (!boton.dataset.fijoDeshabilitado) boton.disabled = false;
            });
        }
    }

    // Solo el ADMIN puede ver la lista de equipos desactivados para volver a activarlos.
    function viendoDesactivados() {
        return administrador && porId('verDesactivados').checked;
    }

    // Carga el catálogo (activos, disponibles o desactivados) y el estado de incidencias.
    async function cargar(reiniciar = true) {
        const desactivados = viendoDesactivados();
        porId('disponibles').disabled = desactivados;
        porId('tipoLista').textContent = desactivados ? 'Equipos desactivados' : 'Equipos activos';

        if (desactivados) {
            equipos = await obtenerJson('/api/equipos/desactivados');
            equiposSolicitados = new Set();
        } else if (administrador) {
            equipos = await obtenerJson(`/api/equipos?disponibles=${porId('disponibles').checked}`);
            equiposSolicitados = new Set();
            // Para distinguir "En mantenimiento" y "Dañado" de un equipo simplemente prestado.
            const devueltos = await obtenerJson('/api/prestamos?estado=DEVUELTO').catch(() => []);
            const abiertas = devueltos.filter(p => p.incidenciaAtendida === false);
            equiposEnMantenimiento = new Set(abiertas.filter(p => p.enMantenimiento === true).map(p => p.equipoId));
            equiposDanados = new Set(abiertas.filter(p => p.condicionDevolucion === 'DANADO' && p.enMantenimiento !== true).map(p => p.equipoId));
        } else {
            const [listaEquipos, misSolicitudes] = await Promise.all([
                obtenerJson(`/api/equipos?disponibles=${porId('disponibles').checked}`),
                obtenerJson('/api/prestamos/mios').catch(() => [])
            ]);
            equipos = listaEquipos;
            equiposSolicitados = new Set(
                misSolicitudes.filter(p => ESTADOS_PRESTAMO_ACTIVOS.has(p.estado)).map(p => p.equipoId)
            );
        }
        mostrarEquipos(reiniciar);
    }

    function mostrarEquipos(reiniciar = true) {
        const resultados = equipos.filter(equipo =>
            normalizarTexto(`${equipo.codigo ?? ''} ${equipo.nombre} ${equipo.descripcion ?? ''}`).includes(busqueda));
        porId('contador').textContent = `${resultados.length} ${resultados.length === 1 ? 'equipo' : 'equipos'}`;
        paginadorEquipos.mostrar(resultados, reiniciar);
    }

    function insigniaDisponibilidad(equipo) {
        if (equipo.activo === false) return crearInsignia('text-bg-dark', 'Desactivado');
        if (!equipo.disponible && equiposEnMantenimiento.has(equipo.id)) {
            return crearInsignia('text-bg-info', 'En mantenimiento');
        }
        if (!equipo.disponible && equiposDanados.has(equipo.id)) {
            return crearInsignia('text-bg-danger', 'Dañado');
        }
        return equipo.disponible
            ? crearInsignia('text-bg-success', 'Disponible')
            : crearInsignia('text-bg-secondary', 'No disponible');
    }

    function crearBoton(texto, clase, alPulsar) {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = `btn btn-sm ${clase}`;
        boton.textContent = texto;
        boton.addEventListener('click', alPulsar);
        return boton;
    }

    function crearAccionesEquipo(equipo, celdaAcciones) {
        if (viendoDesactivados()) {
            const activar = crearBoton('Activar', 'btn-outline-success', () => {
                accion(async () => {
                    await enviarJson(`/api/equipos/${equipo.id}/activar`, 'PUT');
                    await cargar(false);
                    mostrarMensaje(`«${equipo.nombre}» volvió al catálogo.`, 'success');
                });
            });
            activar.setAttribute('aria-label', `Activar equipo ${equipo.nombre}`);
            celdaAcciones.append(activar);
            return;
        }
        if (administrador) {
            const editar = crearBoton('Editar', 'btn-outline-primary me-2', () => abrirModalEquipo(equipo));
            const desactivar = crearBoton('Desactivar', 'btn-outline-danger', () => abrirModalDesactivar(equipo));
            celdaAcciones.append(editar, desactivar);
            return;
        }
        if (!equipo.disponible) {
            celdaAcciones.textContent = 'No disponible para solicitar';
            return;
        }
        if (equiposSolicitados.has(equipo.id)) {
            const enCurso = crearBoton('Solicitud en curso', 'btn-outline-secondary', () => {});
            enCurso.disabled = true;
            enCurso.dataset.fijoDeshabilitado = 'true';
            celdaAcciones.append(enCurso);
            return;
        }
        const solicitar = crearBoton('Solicitar equipo', 'btn-outline-primary', () => abrirModalSolicitud(equipo));
        solicitar.setAttribute('aria-label', `Solicitar equipo ${equipo.nombre}`);
        celdaAcciones.append(solicitar);
    }

    // Dibuja la página actual de la tabla (10 filas por página).
    function dibujarEquipos(pagina) {
        const tabla = porId('equipos');
        tabla.replaceChildren();
        if (pagina.length === 0) {
            const fila = document.createElement('tr');
            crearCelda(fila, viendoDesactivados() ? 'No hay equipos desactivados.' : 'No hay equipos que coincidan con el filtro.').colSpan = 5;
            tabla.append(fila);
            return;
        }
        for (const equipo of pagina) {
            const fila = document.createElement('tr');
            crearCelda(fila, equipo.codigo);
            crearCelda(fila, equipo.nombre);
            crearCelda(fila, equipo.descripcion);
            crearCelda(fila, '').replaceChildren(insigniaDisponibilidad(equipo));
            crearAccionesEquipo(equipo, crearCelda(fila, ''));
            tabla.append(fila);
        }
    }

    const paginadorEquipos = crearPaginador(porId('paginador'), dibujarEquipos);

    // ---- Eventos ----

    porId('busqueda').addEventListener('submit', evento => {
        evento.preventDefault();
        busqueda = normalizarTexto(porId('textoBusqueda').value.trim());
        mostrarEquipos();
    });

    porId('cancelarDesactivar').addEventListener('click', () => porId('modalDesactivar').close());
    porId('modalDesactivar').addEventListener('cancel', evento => {
        if (ocupado) evento.preventDefault();
    });
    porId('formDesactivar').addEventListener('submit', evento => {
        evento.preventDefault();
        if (!equipoADesactivar) return;
        const equipo = equipoADesactivar;
        accion(async () => {
            const error = porId('errorDesactivar');
            ocultarAlerta(error);
            try {
                await enviarJson(`/api/equipos/${equipo.id}/desactivar`, 'PUT');
            } catch (fallo) {
                error.textContent = fallo.message;
                error.hidden = false;
                return;
            }
            porId('modalDesactivar').close();
            await cargar(false);
            mostrarMensaje('Equipo desactivado. Se conservó su historial; puedes activarlo con «Ver desactivados».', 'success');
        });
    });
    porId('verDesactivados').addEventListener('change', () => accion(cargar));

    porId('cancelarSolicitud').addEventListener('click', () => porId('solicitar').close());
    porId('solicitar').addEventListener('cancel', evento => {
        if (ocupado) evento.preventDefault();
    });
    porId('formSolicitar').addEventListener('submit', evento => {
        evento.preventDefault();
        if (!equipoElegido) return;
        accion(async () => {
            const errorSolicitud = porId('errorSolicitud');
            ocultarAlerta(errorSolicitud);
            try {
                await enviarJson('/api/prestamos', 'POST', { equipoId: equipoElegido.id });
            } catch (error) {
                errorSolicitud.textContent = error.message;
                errorSolicitud.hidden = false;
                return;
            }
            porId('solicitar').close();
            await cargar(false);
            mostrarMensaje(`Solicitud de ${equipoElegido.nombre} registrada. Puedes verla en Mis solicitudes.`, 'success');
        });
    });

    porId('formEquipo').addEventListener('submit', evento => {
        evento.preventDefault();
        const errorEquipo = porId('errorEquipo');
        ocultarAlerta(errorEquipo);
        const nombre = porId('nombre').value.trim();
        const descripcion = porId('descripcion').value.trim();
        const prefijo = porId('prefijo').value.trim().toUpperCase();
        if (!nombre) {
            errorEquipo.textContent = 'El nombre del equipo es obligatorio.';
            errorEquipo.hidden = false;
            return;
        }
        if (editando === null && prefijo && !/^[A-Z]{3}$/.test(prefijo)) {
            errorEquipo.textContent = 'El prefijo debe tener exactamente 3 letras.';
            errorEquipo.hidden = false;
            return;
        }
        accion(async () => {
            try {
                await enviarJson(
                    editando === null ? '/api/equipos' : `/api/equipos/${editando}`,
                    editando === null ? 'POST' : 'PUT',
                    editando === null ? { nombre, descripcion, prefijo } : { nombre, descripcion }
                );
            } catch (error) {
                errorEquipo.textContent = error.message;
                errorEquipo.hidden = false;
                return;
            }
            cerrarModalEquipo();
            await cargar(false);
            mostrarMensaje('Equipo guardado correctamente.', 'success');
        });
    });

    porId('nombre').addEventListener('input', () => {
        if (editando === null && !prefijoManual) {
            porId('prefijo').value = sugerirPrefijo(porId('nombre').value);
        }
    });
    porId('prefijo').addEventListener('input', () => {
        const campo = porId('prefijo');
        campo.value = campo.value.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
        prefijoManual = campo.value !== '';
    });
    porId('prefijo').addEventListener('blur', () => {
        const campo = porId('prefijo');
        // Si lo dejó vacío al salir del campo, vuelve a sugerirse desde el nombre.
        if (editando === null && campo.value === '') {
            prefijoManual = false;
            campo.value = sugerirPrefijo(porId('nombre').value);
        }
    });
    porId('cancelar').addEventListener('click', cerrarModalEquipo);
    porId('abrirRegistro').addEventListener('click', () => abrirModalEquipo());
    porId('modalEquipo').addEventListener('cancel', evento => {
        if (ocupado) evento.preventDefault();
    });
    porId('actualizar').addEventListener('click', () => accion(cargar));
    porId('disponibles').addEventListener('change', () => accion(cargar));

    async function iniciar() {
        try {
            const sesion = await sesionActual;
            if (!sesion) return;
            administrador = sesion.rol === 'ADMIN';
            porId('abrirRegistro').hidden = !administrador;
            porId('grupoDesactivados').hidden = !administrador;
            porId('disponibles').checked = !administrador;
            porId('actualizar').disabled = false;
            await cargar();
        } catch (error) {
            porId('equipos').replaceChildren();
            mostrarMensaje(error.message);
        }
    }

    iniciar();
})();
