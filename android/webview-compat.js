// The game stores projects and player snapshots as JSON.
if (!window.structuredClone) window.structuredClone = value => JSON.parse(JSON.stringify(value));
if (!Object.hasOwn) Object.hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
if (!Array.prototype.at) {
  Object.defineProperty(Array.prototype, 'at', {value(index) {
    return this[index < 0 ? this.length + index : index];
  }});
}
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (...children) {
    this.textContent = '';
    this.append(...children);
  };
}
