package com.soa.proyecto.repository;

import com.soa.proyecto.model.CondicionEquipo;
import com.soa.proyecto.model.EstadoPrestamo;
import com.soa.proyecto.model.Prestamo;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface PrestamoRepository extends JpaRepository<Prestamo, Long> {

    List<Prestamo> findByUsuarioId(Long usuarioId);

    List<Prestamo> findByEstado(EstadoPrestamo estado);
    //¿Este equipo tiene algún préstamo en este estado exacto?
    // se usa para evitar desactivar un equipo si tiene préstamos aprobados pendientes a entrega
    boolean existsByEquipoIdAndEstado(Long equipoId, EstadoPrestamo estado);
    //¿Este usuario ya tiene un préstamo de este mismo equipo en alguno de estos estados?
    boolean existsByUsuarioIdAndEquipoIdAndEstadoIn(
            Long usuarioId, Long equipoId, Collection<EstadoPrestamo> estados);

    // ¿El equipo está en manos de un usuario o reservado para entregar?
    boolean existsByEquipoIdAndEstadoIn(Long equipoId, Collection<EstadoPrestamo> estados);

    // ¿El equipo tiene una devolución con esa condición cuya incidencia sigue sin resolver?
    boolean existsByEquipoIdAndCondicionDevolucionAndIncidenciaAtendida(
            Long equipoId, CondicionEquipo condicion, Boolean incidenciaAtendida);

    // ¿El equipo está actualmente en mantenimiento por una incidencia?
    boolean existsByEquipoIdAndEnMantenimientoTrue(Long equipoId);

    // Mismas comprobaciones excluyendo el préstamo que se está devolviendo, anulando o resolviendo.
    boolean existsByEquipoIdAndIdNotAndEstadoIn(
            Long equipoId, Long id, Collection<EstadoPrestamo> estados);

    boolean existsByEquipoIdAndIdNotAndCondicionDevolucionAndIncidenciaAtendida(
            Long equipoId, Long id, CondicionEquipo condicion, Boolean incidenciaAtendida);

    boolean existsByEquipoIdAndIdNotAndEnMantenimientoTrue(Long equipoId, Long id);

    long countByUsuarioIdAndEstadoIn(Long usuarioId, Collection<EstadoPrestamo> estados);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select prestamo from Prestamo prestamo where prestamo.id = :id")
    Optional<Prestamo> findByIdForUpdate(@Param("id") Long id);
}
