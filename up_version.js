const fs = require('fs');
const path = require('path');

var in_file_name = process.argv[2] || 'public/index.html';

const filePath = path.resolve(__dirname, in_file_name);

// Чтение содержимого файла
fs.readFile(filePath, 'utf8', (err, data) => {
    if (err) {
        return console.error('Ошибка чтения файла:', err);
    }

    // Регулярное выражение для поиска строки с версией
    const regex = /<script src="bundle\.js\?v=(\d+\.\d+)" onload="window\.initApp\(\);" defer><\/script>/;

    // Поиск совпадения
    const match = data.match(regex);

    if (match) {
        // Извлечение текущей версии
        const currentVersion = match[1];

        // Разделение версии на части
        const versionParts = currentVersion.split('.').map(Number);

        // Увеличение последней части версии
        versionParts[1] += 1;

        // Новая версия
        const newVersion = versionParts.join('.');

        // Замена старой версии на новую
        const updatedData = data.replace(regex, `<script src="bundle.js?v=${newVersion}" onload="window.initApp();" defer></script>`);

        // Запись обновленного содержимого обратно в файл
        fs.writeFile(filePath, updatedData, 'utf8', (err) => {
            if (err) {
                return console.error('Ошибка записи файла:', err);
            }
            console.log(`Версия успешно обновлена на ${newVersion}`);
        });
    } else {
        console.error('Строка с версией не найдена');
    }
});