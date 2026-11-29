// Pure JS XML parser and serializer compatible with DOMParser/XMLSerializer
// Works in both modern browsers (using native DOMParser) and Node.js (using built-in pure JS DOM implementation)

export class MiniNode {
  constructor(nodeName, nodeType = 1) { // 1 = Element, 3 = Text, 9 = Document
    this.nodeName = nodeName;
    this.tagName = nodeName;
    this.nodeType = nodeType;
    this.attributes = {};
    this.childNodes = [];
    this.parentNode = null;
    this._textContent = '';
  }

  get textContent() {
    if (this.nodeType === 3) return this._textContent;
    let text = '';
    for (const c of this.childNodes) {
      if (c.nodeType === 3) {
        text += c._textContent;
      } else {
        text += c.textContent;
      }
    }
    return text;
  }

  set textContent(val) {
    if (this.nodeType === 3) {
      this._textContent = String(val);
    } else {
      this.childNodes = [];
      const textNode = new MiniNode('#text', 3);
      textNode._textContent = String(val);
      textNode.parentNode = this;
      this.childNodes.push(textNode);
    }
  }

  get children() {
    return this.childNodes.filter(c => c.nodeType === 1);
  }

  get firstElementChild() {
    return this.childNodes.find(c => c.nodeType === 1) || null;
  }

  getAttribute(name) {
    return this.attributes[name] !== undefined ? this.attributes[name] : null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  hasAttribute(name) {
    return this.attributes[name] !== undefined;
  }

  appendChild(child) {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child) {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  getElementsByTagName(tagName) {
    const results = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (tagName === '*' || child.tagName === tagName) {
            results.push(child);
          }
          walk(child);
        }
      }
    };
    walk(this);
    return results;
  }

  querySelector(selector) {
    const all = this.querySelectorAll(selector);
    return all.length > 0 ? all[0] : null;
  }

  querySelectorAll(selector) {
    const parts = selector.split(/\s*>\s*/);
    let current = [this];
    for (const part of parts) {
      const next = [];
      for (const node of current) {
        for (const child of node.children) {
          if (part === '*' || child.tagName === part) {
            next.push(child);
          }
        }
      }
      current = next;
    }
    return current;
  }

  cloneNode(deep = false) {
    const clone = new MiniNode(this.nodeName, this.nodeType);
    clone.attributes = { ...this.attributes };
    clone._textContent = this._textContent;
    if (deep) {
      for (const child of this.childNodes) {
        const childClone = child.cloneNode(true);
        childClone.parentNode = clone;
        clone.childNodes.push(childClone);
      }
    }
    return clone;
  }
}

export class MiniDocument extends MiniNode {
  constructor() {
    super('#document', 9);
    this.documentElement = null;
  }

  createElement(tagName) {
    return new MiniNode(tagName, 1);
  }

  createTextNode(text) {
    const t = new MiniNode('#text', 3);
    t.textContent = text;
    return t;
  }

  appendChild(child) {
    super.appendChild(child);
    if (child.nodeType === 1 && !this.documentElement) {
      this.documentElement = child;
    }
    return child;
  }
}

export function parseXmlMini(xmlStr) {
  const doc = new MiniDocument();
  let current = doc;
  let pos = 0;
  const len = xmlStr.length;

  while (pos < len) {
    const openIdx = xmlStr.indexOf('<', pos);
    if (openIdx === -1) {
      // Remaining text
      const text = xmlStr.slice(pos).trim();
      if (text.length > 0 && current !== doc) {
        current.appendChild(doc.createTextNode(decodeXmlEntities(text)));
      }
      break;
    }

    // Text before tag
    if (openIdx > pos) {
      const text = xmlStr.slice(pos, openIdx).trim();
      if (text.length > 0 && current !== doc) {
        current.appendChild(doc.createTextNode(decodeXmlEntities(text)));
      }
    }

    // Check comment <!-- ... -->
    if (xmlStr.startsWith('<!--', openIdx)) {
      const closeComment = xmlStr.indexOf('-->', openIdx + 4);
      pos = closeComment === -1 ? len : closeComment + 3;
      continue;
    }

    // Check declaration <? ... ?> or <! ... >
    if (xmlStr.startsWith('<?', openIdx)) {
      const closeDecl = xmlStr.indexOf('?>', openIdx + 2);
      pos = closeDecl === -1 ? len : closeDecl + 2;
      continue;
    }
    if (xmlStr.startsWith('<!', openIdx)) {
      const closeDecl = xmlStr.indexOf('>', openIdx + 2);
      pos = closeDecl === -1 ? len : closeDecl + 1;
      continue;
    }

    // Closing tag </tagName>
    if (xmlStr[openIdx + 1] === '/') {
      const closeIdx = xmlStr.indexOf('>', openIdx + 2);
      if (closeIdx === -1) break;
      if (current.parentNode) {
        current = current.parentNode;
      }
      pos = closeIdx + 1;
      continue;
    }

    // Opening or self-closing tag <tagName attrs /?>
    const closeIdx = xmlStr.indexOf('>', openIdx + 1);
    if (closeIdx === -1) break;

    const tagContent = xmlStr.slice(openIdx + 1, closeIdx).trim();
    const isSelfClosing = tagContent.endsWith('/');
    const cleanContent = isSelfClosing ? tagContent.slice(0, -1).trim() : tagContent;

    const spaceIdx = cleanContent.search(/\s/);
    let tagName = cleanContent;
    let attrStr = '';
    if (spaceIdx !== -1) {
      tagName = cleanContent.slice(0, spaceIdx);
      attrStr = cleanContent.slice(spaceIdx + 1).trim();
    }

    const el = doc.createElement(tagName);
    if (attrStr.length > 0) {
      // Parse attributes
      const attrRegex = /([\w:.-]+)\s*=\s*(["'])(.*?)\2/g;
      let am;
      while ((am = attrRegex.exec(attrStr)) !== null) {
        el.setAttribute(am[1], am[3]);
      }
    }

    current.appendChild(el);
    if (!isSelfClosing) {
      current = el;
    }

    pos = closeIdx + 1;
  }

  return doc;
}

export function serializeXmlMini(node, indent = '') {
  if (node.nodeType === 9) { // Document
    let out = '<?xml version="1.0" encoding="UTF-8"?>\n';
    if (node.documentElement) {
      out += serializeXmlMini(node.documentElement, '');
    }
    return out;
  }

  if (node.nodeType === 3) { // Text
    return encodeXmlEntities(node.textContent);
  }

  if (node.nodeType === 1) { // Element
    let attrs = '';
    for (const [k, v] of Object.entries(node.attributes)) {
      attrs += ` ${k}="${encodeXmlEntities(v)}"`;
    }

    const hasChildren = node.childNodes.length > 0;
    if (!hasChildren) {
      return `${indent}<${node.tagName}${attrs}/>\n`;
    }

    const isSimpleText = node.childNodes.length === 1 && node.childNodes[0].nodeType === 3;
    if (isSimpleText) {
      const text = encodeXmlEntities(node.childNodes[0].textContent);
      return `${indent}<${node.tagName}${attrs}>${text}</${node.tagName}>\n`;
    }

    let out = `${indent}<${node.tagName}${attrs}>\n`;
    for (const child of node.childNodes) {
      if (child.nodeType === 1) {
        out += serializeXmlMini(child, indent + '  ');
      } else if (child.nodeType === 3 && child.textContent.trim()) {
        out += `${indent}  ${encodeXmlEntities(child.textContent.trim())}\n`;
      }
    }
    out += `${indent}</${node.tagName}>\n`;
    return out;
  }

  return '';
}

function encodeXmlEntities(str) {
  if (typeof str !== 'string') return String(str);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(str) {
  if (typeof str !== 'string') return String(str);
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

export function parseXml(xmlString) {
  if (typeof window !== 'undefined' && window.DOMParser) {
    return new window.DOMParser().parseFromString(xmlString, 'application/xml');
  }
  return parseXmlMini(xmlString);
}

export function serializeXml(docOrNode) {
  if (typeof window !== 'undefined' && window.XMLSerializer && typeof window.Node !== 'undefined' && (docOrNode instanceof window.Node)) {
    let xml = new window.XMLSerializer().serializeToString(docOrNode);
    if (!xml.startsWith('<?xml')) {
      xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
    }
    return xml;
  }
  return serializeXmlMini(docOrNode);
}
