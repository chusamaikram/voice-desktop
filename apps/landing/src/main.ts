import { initDownloadButtons } from './ui/download';
import { initHeader } from './ui/header';
import { initMenu } from './ui/menu';
import { initReveal } from './ui/reveal';
import { initTabs } from './ui/tabs';
import { initTyping } from './ui/typing';

// Module scripts run once the document is parsed: hide the page loader now.
document.documentElement.classList.add('is-ready');

initHeader();
initMenu();
initTabs();
initDownloadButtons();
initReveal();
initTyping();
