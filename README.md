# Harmony Club · Tu mapa de fuerza

Web estática inspirada en el sistema de rangos de Symmetry. Subes el CSV que exporta **Hevy** y te devuelve un rango por grupo muscular (Bronce → Plata → Oro → Rubí → Esmeralda → Diamante → Maestro → Élite), un rango general y un índice de simetría.

Todo se calcula en el navegador: el CSV no sale de tu dispositivo.

> Proyecto de aficionado. No está afiliado a Symmetry ni a Hevy, y los rangos son orientativos, no percentiles de una población real ni mediciones oficiales.

## Publicarlo en GitHub Pages

1. Crea un repositorio nuevo y sube estos archivos a la raíz: `index.html`, `style.css`, `mena.webp`, `mena-luz.webp`, `app.js`, `ranks.js` y este `README.md`.
2. En el repositorio ve a **Settings → Pages**.
3. En **Build and deployment**, elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
4. Guarda. En uno o dos minutos la web estará en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

Para probarlo en local basta con abrir `index.html` en el navegador.

## Cómo conseguir el CSV

En Hevy: **Perfil → Ajustes → Exportar datos → Exportar entrenamientos**. El archivo se llama `hevy_workouts.csv` y necesita, como mínimo, las columnas `exercise_title`, `weight_kg` y `reps`. Si también trae `start_time` y `set_type`, se usan para filtrar por periodo y descartar series de calentamiento. Las fechas en español (`19 nov 2026, 14:34`) o en inglés funcionan igual.

Se reconocen los nombres en español e inglés de los ejercicios compatibles. Las variantes equivalentes comparten criterio de puntuación y gráfica; no se mezclan ejercicios de equipos distintos. Si queda alguno sin reconocer, puedes corregirlo en «Clasificar ejercicios».

## Cómo se calcula

1. Se descartan las series de calentamiento y las que no tienen de 1 a 12 repeticiones.
2. En cada sesión se toma el mejor 1RM estimado de cada ejercicio con la fórmula de Epley. Una repetición equivale a la carga levantada.
3. El rango usa un ajuste suave del peso corporal: `78 × √(peso / 78)`. La escala no cambia a 78 kg. Se divide entre ese peso de referencia ajustado y entre el coeficiente `k` del ejercicio, que indica lo difícil que es respecto al press banca con barra (`k = 1`). El resultado se compara con una escala orientativa de fuerza relativa (`ANCHORS` en `ranks.js`) que va de 0 a 100.
4. Cada ejercicio aporta su mejor marca en el intervalo elegido. Para el músculo se toma la media simple de las puntuaciones de hasta **tres ejercicios**, elegidos por número de sesiones válidas. Las marcas más bajas no reducen la puntuación de un ejercicio. El rango del músculo puede cambiar si el intervalo cambia qué ejercicios entran en su top tres. A igual frecuencia, las referencias fiables tienen prioridad. El selector superior filtra fechas de forma inclusiva y cada ficha muestra qué ejercicios cuentan y en cuántas sesiones aparecieron.
5. El rango se asigna por puntuación orientativa:

| Rango | Puntuación mínima |
|---|---:|
| Bronce | 0 |
| Plata | 40 |
| Oro | 60 |
| Rubí | 70 |
| Esmeralda | 80 |
| Diamante | 90 |
| Maestro | 95 |
| Élite | 99 |

6. El **rango global** es la media de los grupos musculares con datos. Se muestra la cobertura y se avisa si hay menos de 6 de 12 grupos evaluados. El **índice de simetría** baja cuanto más se separan unos músculos de otros (100 menos 1,5 veces la desviación típica de las puntuaciones). Con un índice de 85 o más y al menos seis grupos evaluados aparece la insignia «Simétrico».
7. La tarjeta de detalle incluye un **simulador**: prueba una marca nueva en uno de los ejercicios que cuentan. La simulación sustituye temporalmente una marca del top, al alza o a la baja, para calcular su efecto en el promedio, el rango global y la simetría. El botón «Volver a la original» elimina la simulación sin cambiar el CSV. Los periodos rápidos cuentan días desde la última fecha del CSV.

Para mujeres, los umbrales se multiplican por 0,62 (tren superior) y 0,8 (tren inferior). Los ejercicios con peso corporal (dominadas) suman tu peso real al lastre para el 1RM mostrado. Para el rango usan el mismo ajuste suave tanto en la carga como en la referencia; así, con las mismas repeticiones y sin lastre, el rango no cambia solo por pesar más.

## Limitaciones

- Los coeficientes de máquinas y poleas son aproximados: cada gimnasio y cada marca cargan distinto. Si una máquina te sale siempre demasiado alta o baja, ajusta su `k`.
- Las mancuernas se cuentan por mancuerna, como las registra Hevy.
- Los ejercicios fuera del catálogo pueden recibir una estimación automática. En «Clasificar ejercicios» puedes corregir el grupo y, opcionalmente, elegir una referencia del mismo grupo y tipo de carga. Sin referencia, el ejercicio queda clasificado sin puntuar. Las correcciones se guardan en este navegador; las de la demo son temporales.
- Hevy no exporta tu peso corporal, así que lo introduces a mano.

## Progreso
La gráfica muestra la mejor estimación de fuerza por día para un solo ejercicio y usa las fechas del CSV. No mezcla ejercicios ni cuenta una importación como sesión. No incluye simulaciones. En ejercicios con peso corporal se aplica el peso que indiques hoy a todas las fechas; las cargas de máquinas son más comparables si usaste el mismo equipo.

El listado separado de importaciones conserva los resúmenes guardados en este navegador. Reimportar el mismo archivo no duplica los nuevos registros.

## Tests

`node --test tests/ranks.test.js`

## Personalizar

Todo lo ajustable está al principio de `ranks.js`:

- `TIERS`: nombres, colores y puntuación mínima de cada rango.
- `ANCHORS`: curva de ratio de fuerza a puntuación.
- `EX`: ejercicio → `[músculo, k, usaPesoCorporal]`. Añade tus ejercicios aquí.
- `FEMALE_FACTOR`: factores para mujeres.

## Estructura

```
index.html   Estructura de la página
style.css    Estilos
app.js       Interfaz: figura, lista de músculos, detalle y tabla
ranks.js     Lógica pura: lectura del CSV y cálculo de rangos (funciona también en Node)
```
