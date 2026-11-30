'use strict';

// Pantalla de acceso (login.html).
(() => {
    const porId = id => document.getElementById(id);

    // Si ya hay una sesión activa, ir directo al inicio.
    fetch('/api/auth/me', { credentials: 'same-origin' })
        .then(r => {
            if (r.ok) window.location.replace('/');
        })
        .catch(() => {});

    function mostrarMensaje(texto, tipo = 'danger') {
        const mensaje = porId('mensaje');
        mensaje.className = `alert alert-${tipo}`;
        mensaje.textContent = texto;
        mensaje.hidden = false;
    }

    if (new URLSearchParams(window.location.search).has('registrado')) {
        mostrarMensaje('Cuenta creada correctamente. Ya puedes iniciar sesión.', 'success');
    }

    // Pide el token CSRF y envía credenciales a Spring Security (POST /api/auth/login).
    async function iniciarSesion(evento) {
        evento.preventDefault();
        const username = porId('username').value.trim();
        const password = porId('password').value;
        const entrar = porId('entrar');
        porId('mensaje').hidden = true;

        if (!username || !password) {
            mostrarMensaje('Debes ingresar el usuario y la contraseña.');
            return;
        }

        entrar.disabled = true;
        try {
            const csrfRespuesta = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
            const csrf = await csrfRespuesta.json();

            const respuesta = await fetch('/api/auth/login', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    [csrf.headerName]: csrf.token
                },
                body: new URLSearchParams({ username, password })
            });

            if (respuesta.ok) {
                window.location.replace('/');
                return;
            }

            const datos = await respuesta.json().catch(() => null);
            mostrarMensaje(datos?.error || 'No se pudo iniciar sesión.');
        } catch {
            mostrarMensaje('Error de conexión. Inténtalo de nuevo.');
        } finally {
            entrar.disabled = false;
        }
    }

    porId('loginForm').addEventListener('submit', iniciarSesion);
})();
