/* SPDX-License-Identifier: Apache-2.0 */
/** Dravo Render's words (the package app/dravo/addons/render): az · en · ru · tr · fa; any other language reads English. */
const az = {
  sub: 'Şəkil və video', about: 'Model real mühitdə: şəhər, meşə, dağ, dəniz; günün işığı, kamera, son keyfiyyətli şəkil və video.', close: 'Bağla',
  place: 'Mühit', light: 'İşıq', camera: 'Kamera', picture: 'Şəkil', video: 'Video', more: 'Əlavə işıq ayarları',
  places: { blank: 'Studiya', urban: 'Şəhər', forest: 'Meşə', mountain: 'Dağ', seaside: 'Dəniz' },
  moments: { morning: 'Səhər', noon: 'Günorta', afternoon: 'Gündüz', golden: 'Qürub', dusk: 'Axşam', night: 'Gecə' },
  spots: { corner: 'Künc sağ', corner2: 'Künc sol', front: 'Ön', back: 'Arxa', left: 'Sol', right: 'Sağ', drone: 'Dron', top: 'Yuxarı', inside: 'İçəri' },
  hour: 'Günün saatı', turn: 'Günəşin tərəfi', cloud: 'Bulud', power: 'Günəşin gücü', exposure: 'Parlaqlıq', lens: 'Obyektiv', ground: 'Yer örtüyü', groundOwn: 'Mühitin özü',
  shape: 'Format', shapeView: 'Ekran', size: 'Ölçü', quality: 'Keyfiyyət', qualities: { draft: 'Sürətli', good: 'Yaxşı', best: 'Ən yaxşı' },
  scene: 'Səhnə kimi saxla', sceneName: 'Render', sceneSaved: 'Kamera saxlanıldı: {name}', shoot: 'Şəkil çək', stop: 'Dayandır', ai: 'Dravo AI',
  paths: { orbit: 'Dövrə', rise: 'Yüksəliş', scenes: 'Səhnələr' }, pathTip: { orbit: 'Kamera modelin ətrafında fırlanır', rise: 'Kamera yerdən dron hündürlüyünə qalxır', scenes: 'Kamera saxlanılmış səhnələrdən keçir' },
  seconds: 'Uzunluq', film: 'Video çək', making: 'Şəkil hazırlanır', filming: 'Video hazırlanır', left: 'təxminən {n} qaldı', building: 'Mühit qurulur…', saved: '{name} ({w} × {h}) saxlanıldı.', stopped: 'Dayandırıldı.',
  few: 'Ən azı iki saxlanılmış səhnə lazımdır.', empty: 'Model boşdur: əvvəl nəsə qurun və ya açın.', noGpu: 'Bu brauzerdə WebGPU yoxdur: canlı görünüş işləyir, son keyfiyyətli şəkil isə yox.', sec: 'san', min: 'dəq', leave: 'Modelə qayıt', on: 'Mühiti aç',
  follow: 'Kameraya görə', followTip: 'Günəş kameranın gördüyü tərəfi işıqlandırır', real: 'Həqiqi yeri', realTip: 'Günəş bu saatda həqiqətən olduğu yerdədir (gölgə yoxlaması üçün)',
};
const en = {
  sub: 'Pictures and videos', about: 'The model in a real place: city, forest, mountains, shore; the light of the day, the camera, finished pictures and videos.', close: 'Close',
  place: 'Place', light: 'Light', camera: 'Camera', picture: 'Picture', video: 'Video', more: 'More light settings',
  places: { blank: 'Studio', urban: 'City', forest: 'Forest', mountain: 'Mountains', seaside: 'Shore' },
  moments: { morning: 'Morning', noon: 'Noon', afternoon: 'Day', golden: 'Sunset', dusk: 'Dusk', night: 'Night' },
  spots: { corner: 'Corner R', corner2: 'Corner L', front: 'Front', back: 'Back', left: 'Left', right: 'Right', drone: 'Drone', top: 'Above', inside: 'Inside' },
  hour: 'Time of day', turn: 'Sun from', cloud: 'Clouds', power: 'Sun strength', exposure: 'Brightness', lens: 'Lens', ground: 'Ground', groundOwn: "The place's own",
  shape: 'Shape', shapeView: 'Screen', size: 'Size', quality: 'Quality', qualities: { draft: 'Fast', good: 'Good', best: 'Best' },
  scene: 'Save as a scene', sceneName: 'Render', sceneSaved: 'Camera saved: {name}', shoot: 'Take the picture', stop: 'Stop', ai: 'Dravo AI',
  paths: { orbit: 'Orbit', rise: 'Rise', scenes: 'Scenes' }, pathTip: { orbit: 'The camera goes round the model', rise: "The camera rises from the ground to a drone's height", scenes: 'The camera goes through the saved scenes' },
  seconds: 'Length', film: 'Make the video', making: 'Making the picture', filming: 'Making the video', left: 'about {n} left', building: 'Building the place…', saved: '{name} ({w} × {h}) saved.', stopped: 'Stopped.',
  few: 'At least two saved scenes are needed.', empty: 'The model is empty: make or open something first.', noGpu: 'This browser has no WebGPU: the live view works, the finished picture does not.', sec: 's', min: 'min', leave: 'Back to the model', on: 'Turn the place on',
  follow: 'By the camera', followTip: 'The sun lights the side the camera sees', real: 'Real position', realTip: 'The sun is where it really is at this hour (to study shadows)',
};
const ru = {
  sub: 'Снимки и видео', about: 'Модель в реальном месте: город, лес, горы, берег; свет дня, камера, готовые снимки и видео.', close: 'Закрыть',
  place: 'Место', light: 'Свет', camera: 'Камера', picture: 'Снимок', video: 'Видео', more: 'Другие настройки света',
  places: { blank: 'Студия', urban: 'Город', forest: 'Лес', mountain: 'Горы', seaside: 'Берег' },
  moments: { morning: 'Утро', noon: 'Полдень', afternoon: 'День', golden: 'Закат', dusk: 'Сумерки', night: 'Ночь' },
  spots: { corner: 'Угол П', corner2: 'Угол Л', front: 'Спереди', back: 'Сзади', left: 'Слева', right: 'Справа', drone: 'Дрон', top: 'Сверху', inside: 'Внутри' },
  hour: 'Время дня', turn: 'Сторона солнца', cloud: 'Облака', power: 'Сила солнца', exposure: 'Яркость', lens: 'Объектив', ground: 'Земля', groundOwn: 'Как в этом месте',
  shape: 'Формат', shapeView: 'Экран', size: 'Размер', quality: 'Качество', qualities: { draft: 'Быстро', good: 'Хорошо', best: 'Лучшее' },
  scene: 'Сохранить как сцену', sceneName: 'Рендер', sceneSaved: 'Камера сохранена: {name}', shoot: 'Сделать снимок', stop: 'Стоп', ai: 'Dravo AI',
  paths: { orbit: 'Облёт', rise: 'Подъём', scenes: 'Сцены' }, pathTip: { orbit: 'Камера обходит модель', rise: 'Камера поднимается с земли на высоту дрона', scenes: 'Камера проходит через сохранённые сцены' },
  seconds: 'Длина', film: 'Снять видео', making: 'Снимок готовится', filming: 'Видео готовится', left: 'осталось около {n}', building: 'Место строится…', saved: '{name} ({w} × {h}) сохранён.', stopped: 'Остановлено.',
  few: 'Нужны хотя бы две сохранённые сцены.', empty: 'Модель пуста: сначала постройте или откройте что-нибудь.', noGpu: 'В этом браузере нет WebGPU: живой вид работает, готовый снимок нет.', sec: 'с', min: 'мин', leave: 'Назад к модели', on: 'Включить место',
  follow: 'По камере', followTip: 'Солнце освещает сторону, которую видит камера', real: 'Как на месте', realTip: 'Солнце там, где оно на самом деле в этот час (для проверки теней)',
};
const tr = {
  sub: 'Resim ve video', about: 'Model gerçek bir yerde: şehir, orman, dağ, deniz; günün ışığı, kamera, son kalite resim ve video.', close: 'Kapat',
  place: 'Ortam', light: 'Işık', camera: 'Kamera', picture: 'Resim', video: 'Video', more: 'Diğer ışık ayarları',
  places: { blank: 'Stüdyo', urban: 'Şehir', forest: 'Orman', mountain: 'Dağ', seaside: 'Deniz' },
  moments: { morning: 'Sabah', noon: 'Öğle', afternoon: 'Gündüz', golden: 'Gün batımı', dusk: 'Akşam', night: 'Gece' },
  spots: { corner: 'Köşe sağ', corner2: 'Köşe sol', front: 'Ön', back: 'Arka', left: 'Sol', right: 'Sağ', drone: 'Dron', top: 'Üstten', inside: 'İçeri' },
  hour: 'Günün saati', turn: 'Güneşin yönü', cloud: 'Bulut', power: 'Güneşin gücü', exposure: 'Parlaklık', lens: 'Objektif', ground: 'Zemin', groundOwn: 'Ortamın kendisi',
  shape: 'Biçim', shapeView: 'Ekran', size: 'Boyut', quality: 'Kalite', qualities: { draft: 'Hızlı', good: 'İyi', best: 'En iyi' },
  scene: 'Sahne olarak kaydet', sceneName: 'Render', sceneSaved: 'Kamera kaydedildi: {name}', shoot: 'Resim çek', stop: 'Durdur', ai: 'Dravo AI',
  paths: { orbit: 'Tur', rise: 'Yükseliş', scenes: 'Sahneler' }, pathTip: { orbit: 'Kamera modelin çevresinde döner', rise: 'Kamera yerden dron yüksekliğine çıkar', scenes: 'Kamera kayıtlı sahnelerden geçer' },
  seconds: 'Uzunluk', film: 'Video çek', making: 'Resim hazırlanıyor', filming: 'Video hazırlanıyor', left: 'yaklaşık {n} kaldı', building: 'Ortam kuruluyor…', saved: '{name} ({w} × {h}) kaydedildi.', stopped: 'Durduruldu.',
  few: 'En az iki kayıtlı sahne gerekli.', empty: 'Model boş: önce bir şey kurun veya açın.', noGpu: 'Bu tarayıcıda WebGPU yok: canlı görünüm çalışır, son kalite resim çalışmaz.', sec: 'sn', min: 'dk', leave: 'Modele dön', on: 'Ortamı aç',
  follow: 'Kameraya göre', followTip: 'Güneş kameranın gördüğü tarafı aydınlatır', real: 'Gerçek yeri', realTip: 'Güneş bu saatte gerçekten olduğu yerdedir (gölge incelemesi için)',
};
const fa = {
  sub: 'عکس و ویدیو', about: 'مدل در یک مکان واقعی: شهر، جنگل، کوه، ساحل؛ نور روز، دوربین، عکس و ویدیوی نهایی.', close: 'بستن',
  place: 'مکان', light: 'نور', camera: 'دوربین', picture: 'عکس', video: 'ویدیو', more: 'تنظیمات بیشتر نور',
  places: { blank: 'استودیو', urban: 'شهر', forest: 'جنگل', mountain: 'کوه', seaside: 'ساحل' },
  moments: { morning: 'صبح', noon: 'ظهر', afternoon: 'روز', golden: 'غروب', dusk: 'گرگ‌ومیش', night: 'شب' },
  spots: { corner: 'گوشهٔ راست', corner2: 'گوشهٔ چپ', front: 'جلو', back: 'پشت', left: 'چپ', right: 'راست', drone: 'پهپاد', top: 'بالا', inside: 'داخل' },
  hour: 'ساعت روز', turn: 'سمت خورشید', cloud: 'ابر', power: 'قدرت خورشید', exposure: 'روشنایی', lens: 'لنز', ground: 'زمین', groundOwn: 'زمین خود مکان',
  shape: 'قالب', shapeView: 'صفحه', size: 'اندازه', quality: 'کیفیت', qualities: { draft: 'سریع', good: 'خوب', best: 'بهترین' },
  scene: 'ذخیره به‌صورت صحنه', sceneName: 'رندر', sceneSaved: 'دوربین ذخیره شد: {name}', shoot: 'گرفتن عکس', stop: 'توقف', ai: 'Dravo AI',
  paths: { orbit: 'چرخش', rise: 'اوج‌گیری', scenes: 'صحنه‌ها' }, pathTip: { orbit: 'دوربین دور مدل می‌چرخد', rise: 'دوربین از زمین تا ارتفاع پهپاد بالا می‌رود', scenes: 'دوربین از صحنه‌های ذخیره‌شده می‌گذرد' },
  seconds: 'طول', film: 'ساخت ویدیو', making: 'عکس آماده می‌شود', filming: 'ویدیو آماده می‌شود', left: 'حدود {n} مانده', building: 'مکان ساخته می‌شود…', saved: '{name} ({w} × {h}) ذخیره شد.', stopped: 'متوقف شد.',
  few: 'دست‌کم دو صحنهٔ ذخیره‌شده لازم است.', empty: 'مدل خالی است: اول چیزی بسازید یا باز کنید.', noGpu: 'این مرورگر WebGPU ندارد: نمای زنده کار می‌کند ولی عکس نهایی نه.', sec: 'ث', min: 'دقیقه', leave: 'بازگشت به مدل', on: 'روشن کردن مکان',
  follow: 'بر اساس دوربین', followTip: 'خورشید سمتی را که دوربین می‌بیند روشن می‌کند', real: 'جای واقعی', realTip: 'خورشید همان‌جایی است که در این ساعت واقعاً هست (برای بررسی سایه)',
};
export const WORDS = { az, en, ru, tr, fa };
export const words = (lang = globalThis.document?.documentElement.lang || 'az') => WORDS[lang] || WORDS[String(lang).slice(0, 2)] || en;
export const say = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
