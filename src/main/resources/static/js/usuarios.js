'use strict';

// Página de usuarios (solo ADMIN): lista con sus préstamos y bloqueo de cuentas.
(() => {
    let usuarios = [];
    let resumen = new Map();
    let usuarioABloquear = null;
    let guardando = false;
    let creando = false;

    const mostrarMensaje = (texto, tipo = 'info') => mostrarAlerta(porId('mensaje'), texto, tipo);

    // Conteo de préstamos activos/vencidos por usuario y validación de alta.
    function contarPrestamosPorUsuario(prestamos) {
        const conteo = new Map();
        for (const p of prestamos) {
            const datos = conteo.get(p.usuarioId) ?? { activos: 0, vencidos: 0 };
            if (ESTADOS_PRESTAMO_ACTIVOS.has(p.estado)) datos.activos++;
            if (estaVencido(p)) datos.vencidos++;
            conteo.set(p.usuarioId, datos);
        }
        return conteo;
    }

    function validarNuevoUsuario({ nombre, username, password }) {
        if (!nombre || !username || !password.trim()) {
            return 'Todos los campos son obligatorios.';
        }
        if (username.includes(' ')) {
            return 'El usuario no debe tener espacios.';
        }
        if (password.length < 8) {
            return 'La contraseña debe tener al menos 8 caracteres.';
        }
        return null;
    }

    // Tabla de usuarios y conteo de préstamos activos/vencidos.
    function dibujarFilas(pagina) {
        const registros = porId('registros');
        registros.replaceChildren();
        for (const usuario of pagina) {
            const datos = resumen.get(usuario.id) ?? { activos: 0, vencidos: 0 };
            const fila = document.createElement('tr');
            crearCelda(fila, usuario.nombre);
            crearCelda(fila, usuario.username);
            crearCelda(fila, null).replaceChildren(
                crearInsignia(usuario.rol === 'ADMIN' ? 'text-bg-dark' : 'text-bg-secondary', usuario.rol)
            );
            crearCelda(fila, null).replaceChildren(
                usuario.bloqueado ? crearInsignia('text-bg-danger', 'Bloqueado') : crearInsignia('text-bg-success', 'Activo')
            );
            crearCelda(fila, datos.activos);
            const vencidos = crearCelda(fila, datos.vencidos);
            if (datos.vencidos > 0) vencidos.className = 'text-danger fw-semibold';
            const acciones = crearCelda(fila, '—');
            if (usuario.rol !== 'ADMIN') {
                const boton = document.createElement('button');
                boton.type = 'button';
                boton.className = `btn btn-sm ${usuario.bloqueado ? 'btn-outline-success' : 'btn-outline-danger'}`;
                boton.textContent = usuario.bloqueado ? 'Desbloquear' : 'Bloquear';
                boton.setAttribute('aria-label', `${boton.textContent} a ${usuario.nombre}`);
                boton.addEventListener('click', () =>
                    usuario.bloqueado ? desbloquear(usuario, boton) : abrirBloqueo(usuario));
                acciones.replaceChildren(boton);
            }
            registros.append(fila);
        }
    }

    const paginador = crearPaginador(porId('paginador'), dibujarFilas);

    function refrescar(reiniciar = true) {
        const texto = normalizarTexto(porId('textoBusqueda').value.trim());
        const soloBloqueados = porId('soloBloqueados').checked;
        const visibles = usuarios.filter(u =>
            (!soloBloqueados || u.bloqueado)
            && (!texto || normalizarTexto(`${u.nombre} ${u.username}`).includes(texto)));
        paginador.mostrar(visibles, reiniciar);
        porId('vacio').hidden = visibles.length !== 0;
    }

    async function cargar(aviso = '', reiniciar = true) {
        if (aviso) mostrarMensaje(aviso, 'success');
        else ocultarAlerta(porId('mensaje'));

        try {
            const [lista, prestamos] = await Promise.all([
                obtenerJson('/api/usuarios'),
                obtenerJson('/api/prestamos')
            ]);
            usuarios = lista;
            resumen = contarPrestamosPorUsuario(prestamos);
            refrescar(reiniciar);
        } catch (error) {
            mostrarMensaje(`No se pudieron cargar los usuarios: ${error.message}`, 'danger');
        }
    }

    // Bloquear y desbloquear cuentas de USUARIO.
    function abrirBloqueo(usuario) {
        usuarioABloquear = usuario;
        porId('textoBloquear').textContent = `¿Bloquear a ${usuario.nombre} (${usuario.username})?`;
        ocultarAlerta(porId('errorBloquear'));
        porId('modalBloquear').showModal();
    }

    async function desbloquear(usuario, boton) {
        if (guardando) return;
        guardando = true;
        if (boton) boton.disabled = true;
        try {
            await enviarJson(`/api/usuarios/${usuario.id}/desbloquear`, 'PUT');
            await cargar(`${usuario.nombre} fue desbloqueado y ya puede solicitar equipos.`, false);
        } catch (error) {
            mostrarMensaje(error.message, 'danger');
        } finally {
            guardando = false;
            if (boton) boton.disabled = false;
        }
    }

    // Nuevo usuario (modal de alta por el administrador).
    porId('abrirNuevo').addEventListener('click', () => {
        porId('formNuevo').reset();
        porId('nuevaPassword').type = 'password';
        ocultarAlerta(porId('errorNuevo'));
        porId('modalNuevo').showModal();
        porId('nuevoNombre').focus();
    });
    porId('verPassword').addEventListener('click', () => {
        const campo = porId('nuevaPassword');
        campo.type = campo.type === 'password' ? 'text' : 'password';
    });
    porId('cancelarNuevo').addEventListener('click', () => porId('modalNuevo').close());
    porId('modalNuevo').addEventListener('cancel', evento => {
        if (creando) evento.preventDefault();
    });
    porId('formNuevo').addEventListener('submit', async evento => {
        evento.preventDefault();
        if (creando) return;
        const error = porId('errorNuevo');
        ocultarAlerta(error);
        const datos = {
            nombre: porId('nuevoNombre').value.trim(),
            username: porId('nuevoUsername').value.trim(),
            password: porId('nuevaPassword').value
        };
        const errorValidacion = validarNuevoUsuario(datos);
        if (errorValidacion) {
            error.textContent = errorValidacion;
            error.hidden = false;
            return;
        }
        creando = true;
        porId('guardarNuevo').disabled = true;
        porId('cancelarNuevo').disabled = true;
        try {
            const creado = await enviarJson('/api/usuarios', 'POST', {
                ...datos,
                rol: porId('nuevoRol').value
            });
            porId('modalNuevo').close();
            await cargar(`Usuario «${creado.username}» creado como ${creado.rol === 'ADMIN' ? 'administrador' : 'usuario'}.`);
        } catch (fallo) {
            error.textContent = fallo.message;
            error.hidden = false;
        } finally {
            creando = false;
            porId('guardarNuevo').disabled = false;
            porId('cancelarNuevo').disabled = false;
        }
    });

    porId('filtros').addEventListener('submit', evento => {
        evento.preventDefault();
        cargar();
    });
    porId('textoBusqueda').addEventListener('input', () => refrescar());
    porId('soloBloqueados').addEventListener('change', () => refrescar());
    porId('cancelarBloquear').addEventListener('click', () => porId('modalBloquear').close());
    porId('modalBloquear').addEventListener('cancel', evento => {
        if (guardando) evento.preventDefault();
    });
    porId('formBloquear').addEventListener('submit', async evento => {
        evento.preventDefault();
        if (guardando || !usuarioABloquear) return;
        guardando = true;
        porId('confirmarBloquear').disabled = true;
        porId('cancelarBloquear').disabled = true;
        ocultarAlerta(porId('errorBloquear'));
        const usuario = usuarioABloquear;
        try {
            await enviarJson(`/api/usuarios/${usuario.id}/bloquear`, 'PUT');
            porId('modalBloquear').close();
            await cargar(`${usuario.nombre} fue bloqueado. Puedes desbloquearlo cuando quieras.`, false);
        } catch (error) {
            porId('errorBloquear').textContent = error.message;
            porId('errorBloquear').hidden = false;
        } finally {
            guardando = false;
            porId('confirmarBloquear').disabled = false;
            porId('cancelarBloquear').disabled = false;
        }
    });

    sesionActual.then(usuario => {
        if (usuario) cargar();
    });
})();
