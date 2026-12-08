// El modelo y los exportadores corren en Node tal cual; lo único que les falta es DOMParser (el importador de SVG).
import { JSDOM } from 'jsdom';

if (typeof globalThis.DOMParser === 'undefined') globalThis.DOMParser = new JSDOM().window.DOMParser;
