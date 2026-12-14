# Modelos 3D — Villagorgona 3D

Coloca tus archivos `.glb` o `.gltf` dentro de esta carpeta (`public/models/`) usando los nombres sugeridos abajo (o actualiza las rutas en `src/core/ModelRegistry.js`).

Mientras un archivo `.glb` no exista en la ruta configurada, el juego usa **modelos procedurales 3D de respaldo** automáticamente para que puedas probar todo desde el primer momento.

## Lista de modelos soportados en `ModelRegistry.js`

| Clave en código | Archivo esperado | Descripción |
|---|---|---|
| `player` | `public/models/player.glb` | Personaje principal (amigo jugador) |
| `friendCompanion` | `public/models/friend_companion.glb` | Amigos acompañantes al inicio |
| `kidnappedFriend` | `public/models/kidnapped_friend.glb` | Amigo raptado que hay que despertar |
| `wifeBoss` | `public/models/wife_boss.glb` | La mujer del amigo (enemiga principal) |
| `warrior` | `public/models/warrior.glb` | Indígenas / guerreros de la tribu |
| `bicycle` | `public/models/bicycle.glb` | Ciclas tiradas en la carretera |
| `hut` | `public/models/hut.glb` | Chozas / cabañas de la tribu |
| `medicine` | `public/models/medicine.glb` | Caja/frascos de medicamentos |
| `tree` | `public/models/tree.glb` | Árboles del bosque (opcional) |

> **Nota sobre animaciones:** Si tus `.glb` traen animaciones (`Idle`, `Walk`, `Run`, `Crouch`, `Attack`), el cargador las detecta automáticamente por nombre aproximado.
