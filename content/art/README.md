# Графические слои Live in Town

Размер карты — 1024 × 1536 px, размер фоновых кадров сцен — 972 × 706 px. Файлы игры и редактора собираются из `content/art`. Макеты интерфейса лежат в [папке референсов](../../docs/references/library).

| Сцена | Фон | Слои и когда их показывать |
|---|---|---|
| Дом | [background.png](home/background.png) | [Конверт на компьютере](home/mail-unread.png) при непрочитанном письме. [Конверт на телефоне](home/sms-unread.png) при непрочитанном СМС. Слои включаются независимо. |
| Кафе · стойка | [background.png](cafe-counter/background.png) | [Мия у стойки](cafe-counter/mia.png) до завершения знакомства. [Чашка](cafe-counter/coffee.png) после просьбы баристы и до передачи кофе Мии. |
| Кафе · столик у окна | [background.png](cafe-window/background.png) | [Мия напротив героя](cafe-window/mia.png) после знакомства и до перемещения в фотомастерскую. Чашка и лампа входят в фон столика. |
| Почта | [background.png](post/background.png) | [Посылка на стойке](post/parcel.png) в момент выдачи. Для обеих посылок используется один слой. |
| Фотомастерская | [background.png](photolab/background.png) | [Мия у рабочего стола](photolab/mia.png) после встречи в беседке. [Отпечаток Алекса](photolab/alex-print.jpg) появляется в диалоге. |
| Библиотека · стойка | [background.png](library-counter/background.png) | [Рут с книгой](library-counter/ruth.png) и [портрет Рут](portraits/ruth.png). |
| Библиотека · читальный зал | [background.png](library-reading-room/background.png) | [Нина с книгой](library-reading-room/nina.png) и [портрет Нины](portraits/nina.png). |
| Библиотека · стеллажи | [background.png](library-shelves/background.png) | — |
| Веломастерская | [background.png](workshop/background.png) | [Стойка](workshop/foreground.png) как предмет сцены на слое 1. [Софи](workshop/sophie.png) как изображение персонажа на слое 2. |
| Беседка · «Тропа к реке» | [Беседка за столом](gazebo/background.png) | [Сидящая Софи](gazebo/sophie.png), [план на столе](gazebo/parking-plan.png) и [исправленный план](gazebo/proposal.png). |
| Беседка · встреча с Мией | [background.png](gazebo/background.png) | [Мия](gazebo/mia.png) на скамейке, [книги](gazebo/books.png) и [камера](gazebo/camera.png) появляются по репликам. [Архивный снимок](gazebo/old-photo.jpg) показывается в диалоге. |
| Тропа у беседки | [background.png](river-trail/background.png) | Скамейка, разметка, тропа за беседкой и ступени к воде входят в фон. |
| Магазин | [background.png](grocery/background.png) | [Лена с коробкой](grocery/lena.png) для разговора о разгрузке. |
| Магазин · входы | [background.png](grocery-loading/background.png) | Слева служебная дверь и ровная площадка для фургона, справа главный вход со ступенями. |
| Веломастерская · план на верстаке | [background.png](workshop-plan/background.png) | [План парковки](workshop-plan/plan.png), карточки [тропы](workshop-plan/path-card.png) и [фургона](workshop-plan/van-card.png), отдельные метки [тропы](workshop-plan/path-mark.png) и [места разгрузки](workshop-plan/van-mark.png). [Исправленный план](workshop-plan/proposal.png) заменяет исходный после решения. |

## Тропа к реке

[Софи](portraits/sophie.png) и [Лена](portraits/lena.png) используют квадратные портреты 256 × 256 px. Их слои в сценах, планы, карточки и метки имеют прозрачность и размер полного кадра 972 × 706 px.

В редакторе выбери фон «Беседка у реки», персонажа «Софи · сидит на скамейке» и предмет «Распечатка парковки · беседка». Для всех сюжетов используй этот общий фон со скамейкой, столом и вазой. Персонажей и предметы размещай отдельными слоями. В финале замени предмет на «Исправленный план · беседка». При открытии мини-игры поверх вида верстака показаны исходный план и обе карточки. Когда карточка стоит верно, её можно заменить меткой. После завершения виден исправленный план.

| Область | Прямоугольник в кадре, `x, y, ширина, высота` |
|---|---|
| Тропа · скамейка и красная разметка | `0, 365, 304, 291` |
| Тропа · начало дорожки за беседкой | `196, 244, 170, 164` |
| Тропа · ступени и осыпающийся берег | `614, 366, 319, 153` |
| План · карточка тропы | `213, 615, 258, 61` |
| План · карточка фургона | `501, 615, 258, 61` |
| План · тропа за беседкой | `514, 215, 133, 52` |
| План · маршрут вдоль осыпающегося берега | `703, 292, 127, 94` |
| План · место фургона у задней двери | `355, 428, 81, 48` |
| План · ступени переднего входа | `249, 477, 63, 36` |

## Координаты

В [layers.json](layers.json) указаны размеры фоновых кадров и прямоугольники слоёв в пикселях. Начало координат в левом верхнем углу. Пара `x, y` задаёт положение PNG, а `width, height` — размер при показе в кадре 972 × 706 px. Файл слоя может иметь собственное разрешение.

Поле `viewport` задаёт границы исходной иллюстрации внутри кадра для прежних сцен. Слева и справа добавлены поля, чтобы сохранить пропорции рисунка. Проценты в редакторе считаются от иллюстрации, поэтому прежние координаты дверей, зданий и персонажей применяются к тем же деталям. На карте и в библиотеке иллюстрация занимает весь кадр.

Фоны и персонажи библиотеки доступны в списках редактора. [Сценарные материалы библиотеки](../districts/old-town/library/design.json) содержат исходный сценарий. Игрок и редактор используют его реализацию в [town.json](../town.json). Ключи в них связывают сцены, диалоги и упражнение внутри проекта сценария.

## Как подготовлены изображения

Встроенный инструмент ImageGen восстановил участки, закрытые объектами, и выделил конверт для телефона. Очищенные участки совмещены с исходными кадрами. Координаты и прозрачность проверены после сохранения PNG.

<details>
<summary>Запросы для ImageGen</summary>

- **Отпечаток Алекса.** Create only one landscape 3:2 in-world photograph filling the image edge to edge. In the illustrated autumn-town game style of the reference, Alex (match the first reference precisely: young adult, curly brown hair, brown eyes, blue knit top) is sitting on the left bench in the second reference's warm wooden gazebo with an open book in his hands, laughing naturally in a candid half-body portrait. Show the blue river through the wooden railing behind him. Mia is behind the camera and therefore unseen. Warm afternoon light, detailed painterly linework, tight horizontal photograph composition, same visual world. No printed border, text, watermark, collage, UI or additional people.
- **Старый снимок беседки.** Create only one horizontal 3:2 archival sepia photograph, edge to edge, of the very same wooden gazebo as the second reference, seen from OUTSIDE and across the river, as if shot from the far end of the stone arch bridge. Looking across calm water with the distinctive wooden gazebo, curved timber railing and multi-sided roof front and center. An old slightly faded and gently grainy print found in a local history book, no people, no lettering, no frame, no collage. Same warmly illustrated game universe. Ignore the character in the first reference.

- **Тропа к реке.** Софи с телефоном как прозрачный слой, с сохранением внешности из мастерской. Тропа с обратной стороны знакомой беседки, скамейка с красной разметкой и ступени у осыпающегося берега. Вид деревянного верстака строго сверху со свободным центром для плана. Лена с коробкой как прозрачный слой в цветах магазина. Внешний вид магазина с ровной площадкой у служебной двери и ступенями перед главным входом. Планы, карточки и метки отрисованы отдельно по фиксированным координатам.

- **home-clean**. Remove only the beige envelope symbol from the left desktop monitor. Reconstruct the smooth very dark blue-gray monitor panel. Preserve the computer, all reflections, the phone, the window and every other object. Use case precise-object-edit. Production clean plate for a layered 2D point-and-click game. Treat the exact input image as the edit target and match its near-square 1310x1200 (or original if different) crop and framing, perspective, visual anchors, dimensions/aspect, linework, textures, highlights and palette as closely as possible. Edit strictly within the specified removed object footprint including its cast shadow only. Reconstruct behind occlusions smoothly. Preserve every other object and alignment throughout, keep straight lines aligned with the source. No UI, labels or added decorations. One full image, opaque.
- **cafe-counter-clean**. Remove only the seated woman Mia in the teal cardigan on the left of center and her cast shadow. The male barista and cup stay. Reconstruct the edge of the left window and terracotta wall, the wooden bar top and front, and the upper part of the existing middle stool under her. All three stools remain in the same positions. Restore the bar front behind her legs. Use case precise-object-edit. Production clean plate for a layered 2D point-and-click game. Treat the exact input image as the edit target and match its near-square 1310x1200 (or original if different) crop and framing, perspective, visual anchors, dimensions/aspect, linework, textures, highlights and palette as closely as possible. Edit strictly within the specified removed object footprint including its cast shadow only. Reconstruct behind occlusions smoothly. Preserve every other object and alignment throughout, keep straight lines aligned with the source. No UI, labels or added decorations. One full image, opaque.
- **cafe-window-clean**. Remove only the seated woman Mia in teal from this close-up, and keep the original seat as an empty chair. Reconstruct the seat back, wall and plant/window details where hidden. Keep the cup and lamp in their exact positions, keep framing and the edge of the table. Use case precise-object-edit. Production clean plate for a layered 2D point-and-click game. Treat the exact input image as the edit target and match its near-square 1310x1200 (or original if different) crop and framing, perspective, visual anchors, dimensions/aspect, linework, textures, highlights and palette as closely as possible. Edit strictly within the specified removed object footprint including its cast shadow only. Reconstruct behind occlusions smoothly. Preserve every other object and alignment throughout, keep straight lines aligned with the source. No UI, labels or added decorations. One full image, opaque.
- **post-clean**. Remove only the large taped cardboard parcel with a pale label from the FRONT COUNTER, just left of the postal clerk. Reconstruct the wooden counter grain and the original backdrop behind it, as well as its shadow. Preserve the clerk, everything on the shelving, the post box, the plant, scanner and computer. Use case precise-object-edit. Production clean plate for a layered 2D point-and-click game. Treat the exact input image as the edit target and match its near-square 1310x1200 (or original if different) crop and framing, perspective, visual anchors, dimensions/aspect, linework, textures, highlights and palette as closely as possible. Edit strictly within the specified removed object footprint including its cast shadow only. Reconstruct behind occlusions smoothly. Preserve every other object and alignment throughout, keep straight lines aligned with the source. No UI, labels or added decorations. One full image, opaque.
- **photolab-clean**. Remove ONLY the standing woman Mia in teal and the tied cardboard parcel at the front left of the workbench. Reconstruct the counter and floor and shelves where the woman stood, and smooth wood where the parcel sat. Preserve the photo equipment, pictures, all other boxes including under the workbench, and camera and layout. Use case precise-object-edit. Production clean plate for a layered 2D point-and-click game. Treat the exact input image as the edit target and match its near-square 1310x1200 (or original if different) crop and framing, perspective, visual anchors, dimensions/aspect, linework, textures, highlights and palette as closely as possible. Edit strictly within the specified removed object footprint including its cast shadow only. Reconstruct behind occlusions smoothly. Preserve every other object and alignment throughout, keep straight lines aligned with the source. No UI, labels or added decorations. One full image, opaque.
- **sms-envelope**. Use case background-extraction. Extract the single flat cream envelope symbol from the computer monitor of the source. Output one clean mailbox envelope icon, retaining the source front view tilted about 4 degrees, warm ivory/tan paper and dark blue-gray crease. Keep its iconic readable rectangular shape. Center it as a standalone game unread SMS icon on actual transparent background, with no monitor, other objects, floor, outline glow, labels, or cast background shadow. Slight margin around silhouette.
- **cafe-coffee-clean**. Use case precise-object-edit. Remove ONLY the cup of coffee and matching saucer at x~650 y~675 of the provided 1310x1200 café counter illustration, including the small shadow. Fill the gap with the existing wooden counter and continue its linework. Keep the woman and barista and all three stools, framing and other details as they are. Full-bleed original camera angle and near-square crop in same aspect ratio. Do not remove other cups on shelves or atop the espresso machine.
</details>
