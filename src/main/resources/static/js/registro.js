'use strict';

// Pantalla de registro público (registro.html).
(() => {
    const porId = id => document.getElementById(id);

    // Si ya hay una sesión activa, ir directo al inicio.
    fetch('/api/auth/me', { credentials: 'same-origin' })
        .then(r => {
            if (r.ok) window.location.replace('/');
        })
        .catch(() => {});

    function mostrarError(texto) {
        const mensaje = porId('mensaje');
        mensaje.textContent = texto;
        mensaje.hidden = false;
    }

    function validarRegistro({ nombre, username, password, confirmarPassword }) {
        if (!nombre || !username || !password || !confirmarPassword) {
            return 'Todos los campos son obligatorios.';
        }
        if (username.includes(' ')) {
            return 'El nombre de usuario no debe contener espacios.';
        }
        if (password.length < 8) {
            return 'La contraseña debe tener al menos 8 caracteres.';
        }
        if (new TextEncoder().encode(password).length > 72) {
            return 'La contraseña no puede superar 72 bytes en UTF-8.';
        }
        if (password !== confirmarPassword) {
            return 'Las contraseñas no coinciden.';
        }
        return null;
    }

    // Valida el formulario, pide CSRF y crea la cuenta USUARIO (POST /api/auth/registro).
    async function registrarUsuario(evento) {
        evento.preventDefault();
        const datosFormulario = {
            nombre: porId('nombre').value.trim(),
            username: porId('username').value.trim(),
            password: porId('password').value,
            confirmarPassword: porId('confirmarPassword').value
        };
        const boton = porId('registrar');
        porId('mensaje').hidden = true;

        const errorValidacion = validarRegistro(datosFormulario);
        if (errorValidacion) {
            mostrarError(errorValidacion);
            return;
        }

        boton.disabled = true;
        try {
            const csrfRespuesta = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
            if (!csrfRespuesta.ok) {
                throw new Error('No se pudo preparar la solicitud.');
            }
            const csrf = await csrfRespuesta.json();

            const respuesta = await fetch('/api/auth/registro', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    [csrf.headerName]: csrf.token
                },
                body: JSON.stringify({
                    nombre: datosFormulario.nombre,
                    username: datosFormulario.username,
                    password: datosFormulario.password
                })
            });

            if (respuesta.ok) {
                window.location.replace('/login.html?registrado=1');
                return;
            }

            const datos = await respuesta.json().catch(() => null);
            mostrarError(datos?.error || 'No se pudo registrar el usuario.');
        } catch {
            mostrarError('Error de conexión. Inténtalo de nuevo.');
        } finally {
            boton.disabled = false;
        }
    }

    porId('registroForm').addEventListener('submit', registrarUsuario);
})();
