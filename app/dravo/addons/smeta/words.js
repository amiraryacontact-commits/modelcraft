/* SPDX-License-Identifier: Apache-2.0 */
/** Dravo Smeta's words (the package app/dravo/addons/smeta): az · en · ru · tr · fa; any other language reads English. */
const az = {
  sub: 'Həcm və qiymət', about: 'Binanın smetası: həcmlər modeldən, qiymətlər öz siyahınızdan.', close: 'Bağla', open: 'Aç',
  tabs: { estimate: 'Smeta', prices: 'Qiymətlər', settings: 'Ayarlar' },
  down: 'Dravo BIM serveri işləmir. Bir azdan yenidən cəhd edin.', retry: 'Yenidən cəhd et',
  starting: 'Dravo BIM açılır…', counting: 'Smeta hesablanır…', noBuilding: 'Smeta binanın həcmlərindən hesablanır. Əvvəlcə Dravo BIM-də bina qurun.', openBim: 'BIM panelini aç',
  total: 'Cəmi', totalVat: 'Cəmi, ƏDV daxil', noPriceYet: 'Qiymət yoxdur', fill: 'Qiymətləri yaz', write: 'qiymət yaz',
  level: {
    empty: 'Yalnız həcmlər hesablanıb: siyahıda qiymət yoxdur, ona görə bu hələ smeta deyil.', noPrice: '{n} işin qiyməti yoxdur, cəm yarımçıqdır.',
    types: 'Smetaya düşməyən {n} element növü: {list}.', loose: 'Avtomatik qiymətləndirilmir, ayrıca hesablayın: {list}.', missing: 'Siyahıda olmayan kodlar: {list}.',
    clash: 'Siyahı {a} ilədir, smeta {b} ilə: qiymətlər çevrilmir. Ayarlarda ikinci valyutanı {a} edin və məzənnəsini yazın.', ok: 'Bütün işlərin qiyməti var.',
  },
  left: 'Smetaya düşməyənlər', leftHint: 'Hansı qiymətlə hesablanacağını seçin.', choose: 'Qiymət sətri seçin', newRow: 'Yeni qiymət sətri', linked: '{name} indi {code} ilə hesablanır.',
  sums: { direct: 'Birbaşa xərclər', labourTax: 'Əmək haqqına ayırmalar', overheads: 'Qaimə xərcləri', profit: 'Mənfəət', net: 'ƏDV-siz cəm', vat: 'ƏDV', total: 'Ümumi cəm' },
  recount: 'Yenidən hesabla', csv: 'Excel (CSV)', report: 'Smeta', cols: { code: 'Kod', name: 'İş', qty: 'Həcm', price: 'Vahid qiyməti' },
  list: 'Qiymət siyahısı', aboutList: 'Siyahı haqqında', listName: 'Adı', year: 'İl', source: 'Mənbə', newList: 'Yeni siyahı', copyOf: '{name} (yeni)', delList: 'Siyahını sil', delAsk: '"{name}" siyahısı {n} sətri ilə silinsin?', del: 'Sil',
  four: { m: 'Material', l: 'Əmək', e: 'Texnika', t: 'Nəqliyyat' }, search: 'Kod və ya ad', show: { all: 'Hamısı', used: 'Bu binada', empty: 'Qiymətsiz' }, nothing: 'Uyğun sətir yoxdur.', more: 'Daha {n} sətir var: axtarışla tapın.',
  add: 'Sətir', edit: 'Sətri dəyiş', code: 'Kod', name: 'Ad', unit: 'Vahid', chapter: 'Bölmə', codeUsed: 'Model bu koda bağlıdır', codeTaken: '{code} kodu artıq var.', remove: 'Sətri sil',
  fromFile: 'Fayldan', fromFileTip: 'Excel, Word, CSV: "Kod" sütunu və Material, Əmək, Texnika, Nəqliyyat və ya Qiymət', attached: 'Layihədəki fayldan: {name}', template: 'Excel-ə', templateTip: 'Siyahını CSV kimi saxla: Excel-də doldurub "Fayldan" ilə geri gətirin',
  imported: '{u} qiymət yeniləndi, {a} yeni sətir gəldi.', importNone: 'Faylda yeni qiymət yoxdur.', conflicts: 'Vahidi fərqli olduğu üçün toxunulmadı: {list}.', importNew: 'Yeni sətirləri Ayarlarda modelə bağlayın.', pdf: 'PDF cədvəl kimi oxunmur: Excel və ya CSV verin, ya da Dravo AI-dən PDF-dəki qiymətləri yazmağı istəyin.',
  saved: 'Saxlanıldı', undo: 'Geri qaytar', undone: 'Geri qaytarıldı', badNumber: '"{v}" uyğun rəqəm deyil: əvvəlki dəyər qaldı.', shared: 'Siyahı və ayarlar bu kompüterdə saxlanır və bütün layihələr üçün ortaqdır.',
  terms: 'Hesab şərtləri', currency: 'Valyuta', other: 'İkinci valyuta', rate: '1 {o} neçə {c}', pct: '{x}, %',
  norms: 'Sərf normaları', normsHint: '1 m³ betona düşən armatur, qəlib və qazma. "Nümunə" yazılanları öz normativinizlə yoxlayın.', sample: 'nümunə',
  links: 'Modeldən qiymətə', linksHint: 'Modeldəki hər material və element hansı sətirlə hesablanır.', unlink: 'Bağlantını sil',
  classes: { IfcWall: 'Divar', IfcCurtainWall: 'Vitraj', IfcSlab: 'Plitə', IfcColumn: 'Sütun', IfcBeam: 'Tir', IfcFooting: 'Bünövrə', IfcRoof: 'Dam', IfcDoor: 'Qapı', IfcWindow: 'Pəncərə', IfcCovering: 'Üzlük', IfcStair: 'Pilləkən', IfcRailing: 'Məhəccər', IfcPipeSegment: 'Boru', IfcRamp: 'Pandus', IfcMember: 'Karkas elementi', IfcPlate: 'Lövhə' },
  chapters: { Demolition: 'Sökülmə işləri', Earthworks: 'Torpaq işləri', Foundations: 'Bünövrə', Structure: 'Konstruksiya (karkas)', Walls: 'Divarlar', Roof: 'Dam', 'Doors and windows': 'Qapı və pəncərələr', 'Finishes and insulation': 'Bəzək və izolyasiya', Installations: 'Mühəndis sistemləri', 'Site works': 'Meydança işləri', Other: 'Digər' },
};
const en = {
  sub: 'Quantities and prices', about: "The building's estimate: quantities from the model, prices from your own list.", close: 'Close', open: 'Open',
  tabs: { estimate: 'Estimate', prices: 'Prices', settings: 'Settings' },
  down: "Dravo BIM's server is not running. Try again in a moment.", retry: 'Try again',
  starting: 'Opening Dravo BIM…', counting: 'Working out the estimate…', noBuilding: "The estimate comes from the building's quantities. First build one in Dravo BIM.", openBim: 'Open the BIM panel',
  total: 'Total', totalVat: 'Total with VAT', noPriceYet: 'No prices yet', fill: 'Enter the prices', write: 'enter a price',
  level: {
    empty: 'Quantities only: the list has no prices, so this is not an estimate yet.', noPrice: '{n} items have no price: the total is not complete.',
    types: '{n} element types are not in the estimate: {list}.', loose: 'Not priced automatically, work these out apart: {list}.', missing: 'Codes the list does not have: {list}.',
    clash: 'The list is in {a}, the estimate in {b}: the prices are not converted. In Settings make {a} the second currency and give its rate.', ok: 'Every item has a price.',
  },
  left: 'Not in the estimate', leftHint: 'Choose the price each is worked out with.', choose: 'Choose a price row', newRow: 'New price row', linked: '{name} is now worked out with {code}.',
  sums: { direct: 'Direct costs', labourTax: 'Labour contributions', overheads: 'Overheads', profit: 'Profit', net: 'Total without VAT', vat: 'VAT', total: 'Grand total' },
  recount: 'Work out again', csv: 'Excel (CSV)', report: 'Estimate', cols: { code: 'Code', name: 'Work', qty: 'Quantity', price: 'Unit price' },
  list: 'Price list', aboutList: 'About the list', listName: 'Name', year: 'Year', source: 'Source', newList: 'New list', copyOf: '{name} (new)', delList: 'Delete the list', delAsk: 'Delete the list "{name}" with its {n} rows?', del: 'Delete',
  four: { m: 'Material', l: 'Labour', e: 'Equipment', t: 'Transport' }, search: 'Code or name', show: { all: 'All', used: 'This building', empty: 'No price' }, nothing: 'No such row.', more: '{n} more rows: search for them.',
  add: 'Row', edit: 'Change the row', code: 'Code', name: 'Name', unit: 'Unit', chapter: 'Chapter', codeUsed: 'The model is linked to this code', codeTaken: 'The code {code} is already there.', remove: 'Delete the row',
  fromFile: 'From a file', fromFileTip: 'Excel, Word, CSV: a "Code" column and Material, Labour, Equipment, Transport or Price', attached: "From the project's file: {name}", template: 'To Excel', templateTip: 'Save the list as CSV: fill it in in Excel and bring it back with "From a file"',
  imported: '{u} prices updated, {a} new rows.', importNone: 'The file has no new prices.', conflicts: 'Left as they were, their unit is another one: {list}.', importNew: 'Link the new rows to the model in Settings.', pdf: 'A PDF is not read as a table: give an Excel or CSV file, or ask Dravo AI to enter the prices of the PDF.',
  saved: 'Saved', undo: 'Undo', undone: 'Undone', badNumber: '"{v}" is not a value for this: it stays as it was.', shared: 'The list and the settings are kept on this computer and shared by all projects.',
  terms: 'Terms', currency: 'Currency', other: 'Second currency', rate: '1 {o} in {c}', pct: '{x}, %',
  norms: 'Consumption norms', normsHint: 'Rebar, formwork and excavation for 1 m³ of concrete. Check those marked "sample" against your own norms.', sample: 'sample',
  links: 'From the model to the price', linksHint: "The row each material and element of the model is worked out with.", unlink: 'Remove the link',
  classes: { IfcWall: 'Wall', IfcCurtainWall: 'Curtain wall', IfcSlab: 'Slab', IfcColumn: 'Column', IfcBeam: 'Beam', IfcFooting: 'Footing', IfcRoof: 'Roof', IfcDoor: 'Door', IfcWindow: 'Window', IfcCovering: 'Covering', IfcStair: 'Stair', IfcRailing: 'Railing', IfcPipeSegment: 'Pipe', IfcRamp: 'Ramp', IfcMember: 'Frame member', IfcPlate: 'Plate' },
  chapters: { Demolition: 'Demolition', Earthworks: 'Earthworks', Foundations: 'Foundations', Structure: 'Structure', Walls: 'Walls', Roof: 'Roof', 'Doors and windows': 'Doors and windows', 'Finishes and insulation': 'Finishes and insulation', Installations: 'Installations', 'Site works': 'Site works', Other: 'Other' },
};
const ru = {
  sub: 'Объёмы и цены', about: 'Смета здания: объёмы из модели, цены из вашего списка.', close: 'Закрыть', open: 'Открыть',
  tabs: { estimate: 'Смета', prices: 'Цены', settings: 'Настройки' },
  down: 'Сервер Dravo BIM не работает. Попробуйте ещё раз чуть позже.', retry: 'Повторить',
  starting: 'Dravo BIM открывается…', counting: 'Смета считается…', noBuilding: 'Смета считается по объёмам здания. Сначала постройте здание в Dravo BIM.', openBim: 'Открыть панель BIM',
  total: 'Итого', totalVat: 'Итого с НДС', noPriceYet: 'Цен нет', fill: 'Ввести цены', write: 'ввести цену',
  level: {
    empty: 'Посчитаны только объёмы: в списке нет цен, поэтому это ещё не смета.', noPrice: 'Работ без цены: {n}. Итог неполный.',
    types: 'Типов элементов вне сметы: {n}: {list}.', loose: 'Автоматически не расценивается, посчитайте отдельно: {list}.', missing: 'Кодов нет в списке: {list}.',
    clash: 'Список в {a}, смета в {b}: цены не пересчитываются. В настройках сделайте {a} второй валютой и укажите курс.', ok: 'У всех работ есть цена.',
  },
  left: 'Не вошло в смету', leftHint: 'Выберите, по какой цене считать.', choose: 'Выберите строку цены', newRow: 'Новая строка цены', linked: '{name} теперь считается по {code}.',
  sums: { direct: 'Прямые затраты', labourTax: 'Отчисления с зарплаты', overheads: 'Накладные расходы', profit: 'Прибыль', net: 'Итого без НДС', vat: 'НДС', total: 'Всего' },
  recount: 'Пересчитать', csv: 'Excel (CSV)', report: 'Смета', cols: { code: 'Код', name: 'Работа', qty: 'Объём', price: 'Цена за единицу' },
  list: 'Список цен', aboutList: 'О списке', listName: 'Название', year: 'Год', source: 'Источник', newList: 'Новый список', copyOf: '{name} (новый)', delList: 'Удалить список', delAsk: 'Удалить список "{name}", строк: {n}?', del: 'Удалить',
  four: { m: 'Материал', l: 'Труд', e: 'Техника', t: 'Транспорт' }, search: 'Код или название', show: { all: 'Все', used: 'В этом здании', empty: 'Без цены' }, nothing: 'Таких строк нет.', more: 'Ещё строк: {n}. Найдите их поиском.',
  add: 'Строка', edit: 'Изменить строку', code: 'Код', name: 'Название', unit: 'Единица', chapter: 'Раздел', codeUsed: 'Модель связана с этим кодом', codeTaken: 'Код {code} уже есть.', remove: 'Удалить строку',
  fromFile: 'Из файла', fromFileTip: 'Excel, Word, CSV: столбец "Код" и Материал, Труд, Машины, Транспорт или Цена', attached: 'Из файла проекта: {name}', template: 'В Excel', templateTip: 'Сохранить список как CSV: заполните в Excel и верните через "Из файла"',
  imported: 'Обновлено цен: {u}, новых строк: {a}.', importNone: 'В файле нет новых цен.', conflicts: 'Не изменены, единица другая: {list}.', importNew: 'Свяжите новые строки с моделью в настройках.', pdf: 'PDF не читается как таблица: дайте Excel или CSV или попросите Dravo AI внести цены из PDF.',
  saved: 'Сохранено', undo: 'Вернуть', undone: 'Возвращено', badNumber: '"{v}" не подходит: осталось прежнее значение.', shared: 'Список и настройки хранятся на этом компьютере и общие для всех проектов.',
  terms: 'Условия расчёта', currency: 'Валюта', other: 'Вторая валюта', rate: '1 {o} в {c}', pct: '{x}, %',
  norms: 'Нормы расхода', normsHint: 'Арматура, опалубка и выемка на 1 м³ бетона. Отмеченные "пример" проверьте по своим нормам.', sample: 'пример',
  links: 'От модели к цене', linksHint: 'По какой строке считается каждый материал и элемент модели.', unlink: 'Убрать связь',
  classes: { IfcWall: 'Стена', IfcCurtainWall: 'Витраж', IfcSlab: 'Плита', IfcColumn: 'Колонна', IfcBeam: 'Балка', IfcFooting: 'Фундамент', IfcRoof: 'Крыша', IfcDoor: 'Дверь', IfcWindow: 'Окно', IfcCovering: 'Отделка', IfcStair: 'Лестница', IfcRailing: 'Ограждение', IfcPipeSegment: 'Труба', IfcRamp: 'Пандус', IfcMember: 'Элемент каркаса', IfcPlate: 'Лист' },
  chapters: { Demolition: 'Демонтаж', Earthworks: 'Земляные работы', Foundations: 'Фундамент', Structure: 'Конструкции (каркас)', Walls: 'Стены', Roof: 'Крыша', 'Doors and windows': 'Двери и окна', 'Finishes and insulation': 'Отделка и изоляция', Installations: 'Инженерные системы', 'Site works': 'Работы на площадке', Other: 'Прочее' },
};
const tr = {
  sub: 'Metraj ve fiyat', about: 'Binanın keşfi: metraj modelden, fiyatlar kendi listenizden.', close: 'Kapat', open: 'Aç',
  tabs: { estimate: 'Keşif', prices: 'Fiyatlar', settings: 'Ayarlar' },
  down: 'Dravo BIM sunucusu çalışmıyor. Biraz sonra yeniden deneyin.', retry: 'Yeniden dene',
  starting: 'Dravo BIM açılıyor…', counting: 'Keşif hesaplanıyor…', noBuilding: 'Keşif binanın metrajından hesaplanır. Önce Dravo BIM’de bir bina kurun.', openBim: 'BIM panelini aç',
  total: 'Toplam', totalVat: 'Toplam, KDV dahil', noPriceYet: 'Fiyat yok', fill: 'Fiyatları gir', write: 'fiyat gir',
  level: {
    empty: 'Yalnızca metraj hesaplandı: listede fiyat yok, bu yüzden bu henüz bir keşif değil.', noPrice: '{n} işin fiyatı yok, toplam eksik.',
    types: 'Keşfe girmeyen {n} eleman türü: {list}.', loose: 'Otomatik fiyatlanmaz, ayrıca hesaplayın: {list}.', missing: 'Listede olmayan kodlar: {list}.',
    clash: 'Liste {a}, keşif {b} ile: fiyatlar çevrilmiyor. Ayarlarda ikinci para birimini {a} yapın ve kurunu yazın.', ok: 'Bütün işlerin fiyatı var.',
  },
  left: 'Keşfe girmeyenler', leftHint: 'Hangi fiyatla hesaplanacağını seçin.', choose: 'Fiyat satırı seçin', newRow: 'Yeni fiyat satırı', linked: '{name} artık {code} ile hesaplanıyor.',
  sums: { direct: 'Doğrudan maliyet', labourTax: 'İşçilik kesintileri', overheads: 'Genel giderler', profit: 'Kâr', net: 'KDV hariç toplam', vat: 'KDV', total: 'Genel toplam' },
  recount: 'Yeniden hesapla', csv: 'Excel (CSV)', report: 'Keşif', cols: { code: 'Kod', name: 'İş', qty: 'Miktar', price: 'Birim fiyat' },
  list: 'Fiyat listesi', aboutList: 'Liste hakkında', listName: 'Adı', year: 'Yıl', source: 'Kaynak', newList: 'Yeni liste', copyOf: '{name} (yeni)', delList: 'Listeyi sil', delAsk: '"{name}" listesi {n} satırıyla silinsin mi?', del: 'Sil',
  four: { m: 'Malzeme', l: 'İşçilik', e: 'Makine', t: 'Nakliye' }, search: 'Kod veya ad', show: { all: 'Hepsi', used: 'Bu binada', empty: 'Fiyatsız' }, nothing: 'Böyle satır yok.', more: '{n} satır daha var: arayarak bulun.',
  add: 'Satır', edit: 'Satırı değiştir', code: 'Kod', name: 'Ad', unit: 'Birim', chapter: 'Bölüm', codeUsed: 'Model bu koda bağlı', codeTaken: '{code} kodu zaten var.', remove: 'Satırı sil',
  fromFile: 'Dosyadan', fromFileTip: 'Excel, Word, CSV: "Kod" sütunu ve Material, Labour, Equipment, Transport ya da Price', attached: 'Projedeki dosyadan: {name}', template: 'Excel’e', templateTip: 'Listeyi CSV olarak kaydet: Excel’de doldurup "Dosyadan" ile geri getirin',
  imported: '{u} fiyat güncellendi, {a} yeni satır geldi.', importNone: 'Dosyada yeni fiyat yok.', conflicts: 'Birimi farklı olduğu için dokunulmadı: {list}.', importNew: 'Yeni satırları Ayarlarda modele bağlayın.', pdf: 'PDF tablo olarak okunmaz: Excel veya CSV verin ya da Dravo AI’den PDF’teki fiyatları yazmasını isteyin.',
  saved: 'Kaydedildi', undo: 'Geri al', undone: 'Geri alındı', badNumber: '"{v}" uygun bir sayı değil: önceki değer kaldı.', shared: 'Liste ve ayarlar bu bilgisayarda saklanır ve bütün projelerde ortaktır.',
  terms: 'Hesap koşulları', currency: 'Para birimi', other: 'İkinci para birimi', rate: '1 {o} kaç {c}', pct: '{x}, %',
  norms: 'Sarf normları', normsHint: '1 m³ betona düşen donatı, kalıp ve kazı. "Örnek" yazanları kendi normlarınızla kontrol edin.', sample: 'örnek',
  links: 'Modelden fiyata', linksHint: 'Modeldeki her malzeme ve eleman hangi satırla hesaplanıyor.', unlink: 'Bağlantıyı sil',
  classes: { IfcWall: 'Duvar', IfcCurtainWall: 'Giydirme cephe', IfcSlab: 'Döşeme', IfcColumn: 'Kolon', IfcBeam: 'Kiriş', IfcFooting: 'Temel', IfcRoof: 'Çatı', IfcDoor: 'Kapı', IfcWindow: 'Pencere', IfcCovering: 'Kaplama', IfcStair: 'Merdiven', IfcRailing: 'Korkuluk', IfcPipeSegment: 'Boru', IfcRamp: 'Rampa', IfcMember: 'Karkas elemanı', IfcPlate: 'Levha' },
  chapters: { Demolition: 'Yıkım işleri', Earthworks: 'Toprak işleri', Foundations: 'Temel', Structure: 'Taşıyıcı sistem', Walls: 'Duvarlar', Roof: 'Çatı', 'Doors and windows': 'Kapı ve pencereler', 'Finishes and insulation': 'Kaplama ve yalıtım', Installations: 'Tesisat', 'Site works': 'Şantiye işleri', Other: 'Diğer' },
};
const fa = {
  sub: 'مقدار و قیمت', about: 'برآورد هزینهٔ ساختمان: مقدارها از مدل، قیمت‌ها از فهرست خودتان.', close: 'بستن', open: 'باز کردن',
  tabs: { estimate: 'برآورد', prices: 'قیمت‌ها', settings: 'تنظیمات' },
  down: 'سرور Dravo BIM کار نمی‌کند. کمی بعد دوباره امتحان کنید.', retry: 'تلاش دوباره',
  starting: 'Dravo BIM باز می‌شود…', counting: 'برآورد حساب می‌شود…', noBuilding: 'برآورد از مقدارهای ساختمان حساب می‌شود. اول در Dravo BIM یک ساختمان بسازید.', openBim: 'باز کردن پنل BIM',
  total: 'جمع', totalVat: 'جمع با مالیات', noPriceYet: 'قیمتی نیست', fill: 'نوشتن قیمت‌ها', write: 'قیمت را بنویسید',
  level: {
    empty: 'فقط مقدارها حساب شده: فهرست قیمت ندارد، پس این هنوز برآورد نیست.', noPrice: '{n} کار قیمت ندارد و جمع کامل نیست.',
    types: '{n} نوع عنصر در برآورد نیست: {list}.', loose: 'خودکار قیمت‌گذاری نمی‌شود، جدا حساب کنید: {list}.', missing: 'کدهایی که در فهرست نیست: {list}.',
    clash: 'فهرست با {a} و برآورد با {b} است: قیمت‌ها تبدیل نمی‌شود. در تنظیمات {a} را ارز دوم کنید و نرخش را بنویسید.', ok: 'همهٔ کارها قیمت دارد.',
  },
  left: 'بیرون از برآورد', leftHint: 'انتخاب کنید هر کدام با چه قیمتی حساب شود.', choose: 'ردیف قیمت را انتخاب کنید', newRow: 'ردیف قیمت تازه', linked: '{name} حالا با {code} حساب می‌شود.',
  sums: { direct: 'هزینهٔ مستقیم', labourTax: 'کسورات دستمزد', overheads: 'هزینهٔ بالاسری', profit: 'سود', net: 'جمع بدون مالیات', vat: 'مالیات', total: 'جمع کل' },
  recount: 'محاسبهٔ دوباره', csv: 'اکسل (CSV)', report: 'برآورد', cols: { code: 'کد', name: 'کار', qty: 'مقدار', price: 'قیمت واحد' },
  list: 'فهرست قیمت', aboutList: 'دربارهٔ فهرست', listName: 'نام', year: 'سال', source: 'منبع', newList: 'فهرست تازه', copyOf: '{name} (تازه)', delList: 'حذف فهرست', delAsk: 'فهرست "{name}" با {n} ردیف حذف شود؟', del: 'حذف',
  four: { m: 'مصالح', l: 'دستمزد', e: 'ماشین‌آلات', t: 'حمل' }, search: 'کد یا نام', show: { all: 'همه', used: 'این ساختمان', empty: 'بی‌قیمت' }, nothing: 'چنین ردیفی نیست.', more: '{n} ردیف دیگر هست: جست‌وجو کنید.',
  add: 'ردیف', edit: 'تغییر ردیف', code: 'کد', name: 'نام', unit: 'واحد', chapter: 'بخش', codeUsed: 'مدل به این کد وصل است', codeTaken: 'کد {code} از قبل هست.', remove: 'حذف ردیف',
  fromFile: 'از فایل', fromFileTip: 'اکسل، ورد، CSV: ستون Code و Material، Labour، Equipment، Transport یا Price', attached: 'از فایل پروژه: {name}', template: 'به اکسل', templateTip: 'ذخیرهٔ فهرست به‌صورت CSV: در اکسل پر کنید و با «از فایل» برگردانید',
  imported: '{u} قیمت به‌روز شد، {a} ردیف تازه آمد.', importNone: 'فایل قیمت تازه ندارد.', conflicts: 'چون واحدشان فرق دارد دست نخورد: {list}.', importNew: 'ردیف‌های تازه را در تنظیمات به مدل وصل کنید.', pdf: 'PDF مثل جدول خوانده نمی‌شود: اکسل یا CSV بدهید یا از Dravo AI بخواهید قیمت‌های PDF را بنویسد.',
  saved: 'ذخیره شد', undo: 'برگرداندن', undone: 'برگردانده شد', badNumber: '"{v}" عدد مناسبی نیست: مقدار قبلی ماند.', shared: 'فهرست و تنظیمات روی همین کامپیوتر می‌ماند و برای همهٔ پروژه‌ها مشترک است.',
  terms: 'شرایط حساب', currency: 'ارز', other: 'ارز دوم', rate: '۱ {o} چند {c}', pct: '{x}، ٪',
  norms: 'نرم‌های مصرف', normsHint: 'میلگرد، قالب و خاک‌برداری برای ۱ متر مکعب بتن. آن‌ها را که «نمونه» است با آیین‌نامهٔ خود بسنجید.', sample: 'نمونه',
  links: 'از مدل به قیمت', linksHint: 'هر مصالح و عنصر مدل با کدام ردیف حساب می‌شود.', unlink: 'حذف پیوند',
  classes: { IfcWall: 'دیوار', IfcCurtainWall: 'نمای شیشه‌ای', IfcSlab: 'دال', IfcColumn: 'ستون', IfcBeam: 'تیر', IfcFooting: 'پی', IfcRoof: 'سقف', IfcDoor: 'در', IfcWindow: 'پنجره', IfcCovering: 'پوشش', IfcStair: 'پله', IfcRailing: 'نرده', IfcPipeSegment: 'لوله', IfcRamp: 'رمپ', IfcMember: 'عضو اسکلت', IfcPlate: 'ورق' },
  chapters: { Demolition: 'تخریب', Earthworks: 'خاک‌برداری', Foundations: 'پی', Structure: 'سازه', Walls: 'دیوارها', Roof: 'سقف', 'Doors and windows': 'در و پنجره', 'Finishes and insulation': 'نازک‌کاری و عایق', Installations: 'تأسیسات', 'Site works': 'کارهای کارگاه', Other: 'دیگر' },
};
export const WORDS = { az, en, ru, tr, fa };
export const words = (lang = globalThis.document?.documentElement.lang || 'az') => WORDS[lang] || WORDS[String(lang).slice(0, 2)] || en;
export const say = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
/** A chapter as a file may name it (in any of the languages, or the engine's own name) → the engine's name; null when it is none of them. */
export function chapterKey(name) {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return null;
  return Object.keys(en.chapters).find((k) => k.toLowerCase() === s || Object.values(WORDS).some((w) => w.chapters[k].toLowerCase() === s)) || null;
}
/** Numbers as the language writes them; digits stay 0-9 (they are pasted into Excel). */
const LOCALE = { az: 'ru-RU', ru: 'ru-RU', tr: 'tr-TR' };
export const numbers = (lang = globalThis.document?.documentElement.lang || 'az') => {
  const loc = LOCALE[String(lang).slice(0, 2)] || 'en-US';
  const f = (min, max, group = true) => { const x = new Intl.NumberFormat(loc, { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: group }); return (v) => (Number.isFinite(Number(v)) ? x.format(Number(v)) : '—'); };
  return { money: f(2, 2), qty: f(0, 2), field: ((g) => (v) => (v == null ? '' : g(v)))(f(0, 4, false)) };
};
