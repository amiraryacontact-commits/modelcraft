/* SPDX-License-Identifier: Apache-2.0 */
/** Dravo Sculpt's words (the package app/dravo/addons/sculpt): az · en · ru · tr · fa; any other language reads English. */
const az = {
  sub: 'Yon və boya', close: 'Bağla', about: 'Yonma və boyama Dravo səhnəsində, modelin öz obyektlərində: fırçalar, rəng, maska, hazır formalar.',
  none: 'Yonmaq üçün modeldə bir obyekt seçin və ya hazır formadan başlayın.', pick: 'Seçilib', start: 'Seçimi yon', forms: 'Hazır formalar', again: 'Yonmağa davam et',
  many: 'Bir obyekt seçin (qrup, komponent və ya meş).', cannot: 'Bu obyekt yonula bilmir (əyri, yumşaq forma və ya bitki). Əvvəl onu meşə çevirin.', big: 'Bu obyekt çox böyükdür: {n} üçbucaq. Onun bir hissəsini seçin.', empty: 'Bu obyektdə səth yoxdur.',
  shared: '{name}: {n} surəti var, hamısı birlikdə dəyişəcək.', busy: 'Forma hazırlanır…',
  sculpt: 'Yon', paint: 'Boya', draw: 'Çək', on: 'AÇIQ', off: 'BAĞLI', drawTip: 'Bağlı olanda sol düymə kameranı fırladır (Q)', add: 'Əlavə et', take: 'Götür',
  size: 'Ölçü', strength: 'Güc', opacity: 'Örtmə', sym: 'X simmetriya', live: 'Avtomatik detal', liveTip: 'Fırçanın altında səth özü sıxlaşır', more: 'Digər fırçalar',
  finer: 'Detal artır', finerTip: 'Bütün formanı daha xırda üçbucaqlara bölür', relax: 'Hamısını hamarla', relaxTip: 'Bütün səthi bir az yumşaldır', fill: 'Hamısını boya', erase: 'Rəngi sil', smear: 'Rəngləri qarışdır',
  maskClear: 'Maskanı sil', maskFlip: 'Maskanı çevir', done: 'Bitdi', ai: 'Dravo AI', undo: 'Geri al', redo: 'İrəli al', frame: 'Formaya bax', tris: 'üçbucaq', max: 'Forma artıq çox sıxdır.', menu: 'Yon və boya',
  keys: '[ ] ölçü · Shift+[ ] güc · X simmetriya · Q çək · Ctrl götür · Shift hamarla · Esc bitir',
  brush: { clay: 'Gil', draw: 'Qaldır', grab: 'Tut-çək', smooth: 'Hamarla', flatten: 'Düzlə', inflate: 'Şişir', pinch: 'Sıx', crease: 'Qırış', spike: 'Tikan', drag: 'Sürü', bubble: 'Köpük', shrink: 'Yığ', mask: 'Maska' },
  tip: { clay: 'Səthə yastı gil qatı qoyur (Götür: oyur)', draw: 'Səthi yumşaq qaldırır (Götür: endirir)', grab: 'Bir hissəni tutub dartır', smooth: 'Kələ-kötürlüyü yumşaldır', flatten: 'Səthi müstəviyə çəkir', inflate: 'Həcmi şişirir (Götür: kiçildir)', pinch: 'Kənarı itiləşdirir', crease: 'Nazik şırım açır (Götür: tir qaldırır)', spike: 'Sivri uclar çəkir', drag: 'Səthi fırçanın ardınca aparır', bubble: 'Həcmi saxlayıb hamarlayır', shrink: 'Hamarlayıb kiçildir', mask: 'Boyadığınız yer fırçalardan qorunur (Götür: açır)' },
  base: { sphere: 'Gil kürə', head: 'Baş', figure: 'Fiqur', cartoon: 'Cizgi fiqur', animal: 'Heyvan', creature: 'Məxluq', panel: 'Relyef lövhəsi', vase: 'Vaza' },
};
const en = {
  sub: 'Sculpt and paint', close: 'Close', about: 'Sculpting and painting in Dravo\'s scene, on the model\'s own objects: brushes, colour, mask, start forms.',
  none: 'Select one object in the model to sculpt it, or start from a form.', pick: 'Selected', start: 'Sculpt the selection', forms: 'Start forms', again: 'Go on sculpting',
  many: 'Select one object (a group, component or mesh).', cannot: 'This object cannot be sculpted (a curve, a soft form or a plant). Turn it into a mesh first.', big: 'This object is too big: {n} triangles. Select a part of it.', empty: 'This object has no surface.',
  shared: '{name} has {n} copies: they all change together.', busy: 'Preparing the form…',
  sculpt: 'Sculpt', paint: 'Paint', draw: 'Draw', on: 'ON', off: 'OFF', drawTip: 'Off: the left button turns the camera (Q)', add: 'Add', take: 'Take away',
  size: 'Size', strength: 'Strength', opacity: 'Opacity', sym: 'X symmetry', live: 'Automatic detail', liveTip: 'The surface gets finer under the brush', more: 'More brushes',
  finer: 'More detail', finerTip: 'Cuts the whole form into smaller triangles', relax: 'Smooth it all', relaxTip: 'Relaxes the whole surface a little', fill: 'Paint it all', erase: 'Erase colour', smear: 'Blend colours',
  maskClear: 'Clear the mask', maskFlip: 'Turn the mask over', done: 'Done', ai: 'Dravo AI', undo: 'Undo', redo: 'Redo', frame: 'Frame the form', tris: 'triangles', max: 'The form is very fine already.', menu: 'Sculpt and paint',
  keys: '[ ] size · Shift+[ ] strength · X symmetry · Q draw · Ctrl take away · Shift smooth · Esc done',
  brush: { clay: 'Clay', draw: 'Raise', grab: 'Grab', smooth: 'Smooth', flatten: 'Flatten', inflate: 'Inflate', pinch: 'Pinch', crease: 'Crease', spike: 'Spike', drag: 'Drag', bubble: 'Bubble', shrink: 'Shrink', mask: 'Mask' },
  tip: { clay: 'Lays a flat strip of clay (Take away: carves)', draw: 'Raises the surface softly (Take away: lowers it)', grab: 'Pulls a region', smooth: 'Relaxes bumps', flatten: 'Planes the surface', inflate: 'Swells the volume (Take away: shrinks)', pinch: 'Sharpens an edge', crease: 'Cuts a thin groove (Take away: raises a ridge)', spike: 'Pulls sharp points', drag: 'Takes the surface along with the brush', bubble: 'Smooths and keeps the volume', shrink: 'Smooths and draws in', mask: 'What you paint is kept from the brushes (Take away: frees it)' },
  base: { sphere: 'Clay sphere', head: 'Head', figure: 'Figure', cartoon: 'Cartoon', animal: 'Animal', creature: 'Creature', panel: 'Relief panel', vase: 'Vase' },
};
const ru = {
  sub: 'Лепка и краска', close: 'Закрыть', about: 'Лепка и раскраска в сцене Dravo, прямо на объектах модели: кисти, цвет, маска, готовые формы.',
  none: 'Выберите один объект модели или начните с готовой формы.', pick: 'Выбрано', start: 'Лепить выбранное', forms: 'Готовые формы', again: 'Продолжить лепку',
  many: 'Выберите один объект (группу, компонент или сетку).', cannot: 'Этот объект нельзя лепить (кривая, мягкая форма или растение). Сначала превратите его в сетку.', big: 'Объект слишком велик: {n} треугольников. Выберите его часть.', empty: 'У объекта нет поверхности.',
  shared: '{name}: копий {n}, все изменятся вместе.', busy: 'Форма готовится…',
  sculpt: 'Лепка', paint: 'Краска', draw: 'Рисовать', on: 'ВКЛ', off: 'ВЫКЛ', drawTip: 'Выкл: левая кнопка вращает камеру (Q)', add: 'Добавить', take: 'Убрать',
  size: 'Размер', strength: 'Сила', opacity: 'Непрозрачность', sym: 'Симметрия X', live: 'Автодетализация', liveTip: 'Поверхность под кистью становится мельче', more: 'Другие кисти',
  finer: 'Больше деталей', finerTip: 'Делит всю форму на меньшие треугольники', relax: 'Сгладить всё', relaxTip: 'Слегка смягчает всю поверхность', fill: 'Залить всё', erase: 'Стереть цвет', smear: 'Смешать цвета',
  maskClear: 'Снять маску', maskFlip: 'Обратить маску', done: 'Готово', ai: 'Dravo AI', undo: 'Отменить', redo: 'Повторить', frame: 'Показать форму', tris: 'треуг.', max: 'Форма уже очень подробная.', menu: 'Лепка и краска',
  keys: '[ ] размер · Shift+[ ] сила · X симметрия · Q рисовать · Ctrl убрать · Shift сгладить · Esc готово',
  brush: { clay: 'Глина', draw: 'Поднять', grab: 'Захват', smooth: 'Сгладить', flatten: 'Выровнять', inflate: 'Надуть', pinch: 'Сжать', crease: 'Складка', spike: 'Шип', drag: 'Тянуть', bubble: 'Пузырь', shrink: 'Стянуть', mask: 'Маска' },
  tip: { clay: 'Кладёт плоский слой глины (Убрать: вырезает)', draw: 'Мягко поднимает поверхность (Убрать: опускает)', grab: 'Тянет область', smooth: 'Сглаживает неровности', flatten: 'Выравнивает поверхность', inflate: 'Раздувает объём (Убрать: уменьшает)', pinch: 'Заостряет край', crease: 'Режет тонкую бороздку (Убрать: гребень)', spike: 'Вытягивает острые шипы', drag: 'Ведёт поверхность за кистью', bubble: 'Сглаживает, сохраняя объём', shrink: 'Сглаживает и стягивает', mask: 'Закрашенное защищено от кистей (Убрать: снимает)' },
  base: { sphere: 'Шар глины', head: 'Голова', figure: 'Фигура', cartoon: 'Мульт', animal: 'Животное', creature: 'Существо', panel: 'Панель рельефа', vase: 'Ваза' },
};
const tr = {
  sub: 'Yont ve boya', close: 'Kapat', about: 'Dravo sahnesinde, modelin kendi nesnelerinde yontma ve boyama: fırçalar, renk, maske, hazır formlar.',
  none: 'Modelde bir nesne seçin veya hazır bir formdan başlayın.', pick: 'Seçili', start: 'Seçimi yont', forms: 'Hazır formlar', again: 'Yontmaya devam et',
  many: 'Bir nesne seçin (grup, bileşen veya ağ).', cannot: 'Bu nesne yontulamaz (eğri, yumuşak form veya bitki). Önce ağa dönüştürün.', big: 'Bu nesne çok büyük: {n} üçgen. Bir parçasını seçin.', empty: 'Bu nesnenin yüzeyi yok.',
  shared: '{name}: {n} kopyası var, hepsi birlikte değişir.', busy: 'Form hazırlanıyor…',
  sculpt: 'Yont', paint: 'Boya', draw: 'Çiz', on: 'AÇIK', off: 'KAPALI', drawTip: 'Kapalıyken sol düğme kamerayı döndürür (Q)', add: 'Ekle', take: 'Çıkar',
  size: 'Boyut', strength: 'Güç', opacity: 'Örtme', sym: 'X simetri', live: 'Otomatik ayrıntı', liveTip: 'Yüzey fırçanın altında sıklaşır', more: 'Diğer fırçalar',
  finer: 'Ayrıntı artır', finerTip: 'Tüm formu daha küçük üçgenlere böler', relax: 'Hepsini yumuşat', relaxTip: 'Tüm yüzeyi biraz yumuşatır', fill: 'Hepsini boya', erase: 'Rengi sil', smear: 'Renkleri karıştır',
  maskClear: 'Maskeyi sil', maskFlip: 'Maskeyi çevir', done: 'Bitti', ai: 'Dravo AI', undo: 'Geri al', redo: 'Yinele', frame: 'Forma bak', tris: 'üçgen', max: 'Form zaten çok sık.', menu: 'Yont ve boya',
  keys: '[ ] boyut · Shift+[ ] güç · X simetri · Q çiz · Ctrl çıkar · Shift yumuşat · Esc bitir',
  brush: { clay: 'Kil', draw: 'Yükselt', grab: 'Tut-çek', smooth: 'Yumuşat', flatten: 'Düzle', inflate: 'Şişir', pinch: 'Sık', crease: 'Kırışık', spike: 'Diken', drag: 'Sürükle', bubble: 'Köpük', shrink: 'Büz', mask: 'Maske' },
  tip: { clay: 'Yassı kil katmanı koyar (Çıkar: oyar)', draw: 'Yüzeyi yumuşakça yükseltir (Çıkar: alçaltır)', grab: 'Bir bölgeyi çeker', smooth: 'Pürüzleri yumuşatır', flatten: 'Yüzeyi düzleştirir', inflate: 'Hacmi şişirir (Çıkar: küçültür)', pinch: 'Kenarı keskinleştirir', crease: 'İnce oluk açar (Çıkar: sırt yükseltir)', spike: 'Sivri uçlar çeker', drag: 'Yüzeyi fırçayla götürür', bubble: 'Hacmi koruyarak yumuşatır', shrink: 'Yumuşatıp büzer', mask: 'Boyanan yer fırçalardan korunur (Çıkar: açar)' },
  base: { sphere: 'Kil küre', head: 'Baş', figure: 'Figür', cartoon: 'Çizgi figür', animal: 'Hayvan', creature: 'Yaratık', panel: 'Rölyef pano', vase: 'Vazo' },
};
const fa = {
  sub: 'تراش و رنگ', close: 'بستن', about: 'تراش و رنگ در صحنهٔ Dravo، روی اشیای خود مدل: قلم‌ها، رنگ، ماسک و شکل‌های آماده.',
  none: 'یک شیء را در مدل انتخاب کنید یا از یک شکل آماده شروع کنید.', pick: 'انتخاب‌شده', start: 'تراش انتخاب', forms: 'شکل‌های آماده', again: 'ادامهٔ تراش',
  many: 'یک شیء انتخاب کنید (گروه، جزء یا مش).', cannot: 'این شیء تراش نمی‌خورد (منحنی، شکل نرم یا گیاه). ابتدا آن را به مش تبدیل کنید.', big: 'این شیء بسیار بزرگ است: {n} مثلث. بخشی از آن را انتخاب کنید.', empty: 'این شیء سطحی ندارد.',
  shared: '{name}: {n} نسخه دارد و همه با هم تغییر می‌کنند.', busy: 'شکل آماده می‌شود…',
  sculpt: 'تراش', paint: 'رنگ', draw: 'ترسیم', on: 'روشن', off: 'خاموش', drawTip: 'خاموش: دکمهٔ چپ دوربین را می‌چرخاند (Q)', add: 'افزودن', take: 'برداشتن',
  size: 'اندازه', strength: 'قدرت', opacity: 'پوشش', sym: 'تقارن X', live: 'جزئیات خودکار', liveTip: 'سطح زیر قلم ریزتر می‌شود', more: 'قلم‌های دیگر',
  finer: 'جزئیات بیشتر', finerTip: 'کل شکل را به مثلث‌های کوچک‌تر تقسیم می‌کند', relax: 'نرم کردن همه', relaxTip: 'کل سطح را کمی نرم می‌کند', fill: 'رنگ کردن همه', erase: 'پاک کردن رنگ', smear: 'آمیختن رنگ‌ها',
  maskClear: 'پاک کردن ماسک', maskFlip: 'وارونه کردن ماسک', done: 'پایان', ai: 'Dravo AI', undo: 'واگرد', redo: 'ازنو', frame: 'نمایش شکل', tris: 'مثلث', max: 'شکل از پیش بسیار ریز است.', menu: 'تراش و رنگ',
  keys: '[ ] اندازه · Shift+[ ] قدرت · X تقارن · Q ترسیم · Ctrl برداشتن · Shift نرم · Esc پایان',
  brush: { clay: 'گل', draw: 'بالا بردن', grab: 'کشیدن', smooth: 'نرم کردن', flatten: 'صاف کردن', inflate: 'باد کردن', pinch: 'فشردن', crease: 'چین', spike: 'خار', drag: 'بردن', bubble: 'حباب', shrink: 'جمع کردن', mask: 'ماسک' },
  tip: { clay: 'لایهٔ تخت گل می‌گذارد (برداشتن: می‌کند)', draw: 'سطح را نرم بالا می‌برد (برداشتن: پایین)', grab: 'بخشی را می‌کشد', smooth: 'ناهمواری را نرم می‌کند', flatten: 'سطح را صاف می‌کند', inflate: 'حجم را باد می‌کند (برداشتن: کوچک)', pinch: 'لبه را تیز می‌کند', crease: 'شیار نازک می‌زند (برداشتن: برجستگی)', spike: 'نوک‌های تیز می‌کشد', drag: 'سطح را با قلم می‌برد', bubble: 'با حفظ حجم نرم می‌کند', shrink: 'نرم و جمع می‌کند', mask: 'جای رنگ‌شده از قلم‌ها در امان است (برداشتن: آزاد)' },
  base: { sphere: 'کرهٔ گل', head: 'سر', figure: 'پیکره', cartoon: 'کارتونی', animal: 'حیوان', creature: 'موجود', panel: 'لوح برجسته', vase: 'گلدان' },
};
export const WORDS = { az, en, ru, tr, fa };
export const words = (lang = globalThis.document?.documentElement.lang || 'az') => WORDS[lang] || WORDS[String(lang).slice(0, 2)] || en;
export const say = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
