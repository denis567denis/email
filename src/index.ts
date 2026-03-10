/**
 * Точка входа: запуск воркера обработки писем.
 * Использование:
 *   npm run worker     — опрос почты каждые 5 минут
 *   npm run poll       — однократная проверка (npm run worker -- --once)
 */
import './worker.js';
