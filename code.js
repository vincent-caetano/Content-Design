// Content Design: fill Figma layers with built-in or uploaded content.
// Runs in Figma's plugin sandbox. No build step, no server.

figma.showUI(__html__, { width: 340, height: 560, themeColors: true });

var MY_KEY = 'datasets';          // figma.clientStorage: private to this user, all files
var FILE_KEY = 'datasets';        // figma.root plugin data: shared with everyone in this file

// ---------- storage ----------

async function loadMine() {
  var list = await figma.clientStorage.getAsync(MY_KEY);
  return Array.isArray(list) ? list : [];
}

function loadFile() {
  var raw = figma.root.getPluginData(FILE_KEY);
  if (!raw) return [];
  try {
    var list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

async function sendDatasets() {
  var mine = await loadMine();
  var shared = loadFile();
  mine.forEach(function (d) { d.scope = 'me'; });
  shared.forEach(function (d) { d.scope = 'file'; });
  figma.ui.postMessage({ type: 'datasets', datasets: shared.concat(mine) });
}

async function saveDataset(dataset) {
  if (dataset.scope === 'file') {
    var shared = loadFile().filter(function (d) { return d.id !== dataset.id; });
    shared.unshift(dataset);
    try {
      figma.root.setPluginData(FILE_KEY, JSON.stringify(shared));
    } catch (e) {
      return 'Too large to store in this file. Try saving it for yourself only.';
    }
  } else {
    var mine = (await loadMine()).filter(function (d) { return d.id !== dataset.id; });
    mine.unshift(dataset);
    try {
      await figma.clientStorage.setAsync(MY_KEY, mine);
    } catch (e) {
      return 'Storage is full (Figma allows about 5 MB per plugin). Delete a set or use smaller images.';
    }
  }
  return null;
}

async function deleteDataset(id, scope) {
  if (scope === 'file') {
    var shared = loadFile().filter(function (d) { return d.id !== id; });
    figma.root.setPluginData(FILE_KEY, JSON.stringify(shared));
  } else {
    var mine = (await loadMine()).filter(function (d) { return d.id !== id; });
    await figma.clientStorage.setAsync(MY_KEY, mine);
  }
}

// ---------- selection ----------

function readingOrder(a, b) {
  var ay = a.absoluteTransform[1][2], by = b.absoluteTransform[1][2];
  if (Math.abs(ay - by) > 2) return ay - by;
  return a.absoluteTransform[0][2] - b.absoluteTransform[0][2];
}

function isLocked(node) {
  return node.locked === true;
}

// Selected text layers, plus every text layer inside selected frames and groups.
function textTargets() {
  var out = [];
  figma.currentPage.selection.forEach(function (node) {
    if (node.type === 'TEXT') {
      out.push(node);
    } else if ('findAll' in node) {
      node.findAll(function (n) { return n.type === 'TEXT' && n.visible && !isLocked(n); })
        .forEach(function (n) { out.push(n); });
    }
  });
  return out.sort(readingOrder);
}

// Selected layers that can take an image fill. A selected frame or group with no fill of its
// own passes the image to the shapes inside it, so "select the card, fill avatars" works.
function imageTargets() {
  var out = [];
  figma.currentPage.selection.forEach(function (node) {
    if (node.type === 'TEXT') return;
    if (node.type === 'GROUP' || ((node.type === 'FRAME' || node.type === 'COMPONENT' || node.type === 'INSTANCE') &&
        Array.isArray(node.fills) && node.fills.length === 0 && node.children.length)) {
      var inner = node.findAll(function (n) {
        return n.type !== 'TEXT' && 'fills' in n && Array.isArray(n.fills) &&
          n.fills.some(function (f) { return f.type === 'IMAGE'; });
      });
      if (!inner.length) {
        inner = node.findAll(function (n) {
          return n.type === 'RECTANGLE' || n.type === 'ELLIPSE' || n.type === 'POLYGON';
        });
      }
      inner.forEach(function (n) { out.push(n); });
      return;
    }
    if ('fills' in node) out.push(node);
  });
  return out.sort(readingOrder);
}

function sendSelection() {
  var sel = figma.currentPage.selection;
  figma.ui.postMessage({
    type: 'selection',
    count: sel.length,
    text: textTargets().length,
    image: imageTargets().length
  });
}

// ---------- filling ----------

function picker(values, order) {
  var i = 0;
  var bag = [];
  return function () {
    if (order === 'random') {
      // Shuffle-bag: no repeats until every value has been used once.
      if (!bag.length) {
        bag = values.slice();
        for (var k = bag.length - 1; k > 0; k--) {
          var j = Math.floor(Math.random() * (k + 1));
          var t = bag[k]; bag[k] = bag[j]; bag[j] = t;
        }
      }
      return bag.pop();
    }
    var v = values[i % values.length];
    i++;
    return v;
  };
}

async function loadFonts(node) {
  if (node.hasMissingFont) return false;
  var fonts = node.fontName === figma.mixed
    ? node.getRangeAllFontNames(0, node.characters.length)
    : [node.fontName];
  for (var i = 0; i < fonts.length; i++) await figma.loadFontAsync(fonts[i]);
  return true;
}

async function setText(node, value) {
  if (!(await loadFonts(node))) return false;
  node.characters = String(value);
  return true;
}

async function fillText(values, order) {
  var targets = textTargets();
  if (!targets.length) return notify('Select text layers, or a frame that has text in it.', true);
  var next = picker(values, order);
  var done = 0, skipped = 0;
  for (var i = 0; i < targets.length; i++) {
    if (await setText(targets[i], next())) done++; else skipped++;
  }
  notify(plural(done, 'layer') + ' filled' + (skipped ? ', ' + skipped + ' skipped (missing font)' : ''));
}

function normalise(name) {
  return String(name).replace(/^[#@$]/, '').trim().toLowerCase();
}

// Fill whole rows: each selected frame gets one row, and text layers named like a column
// (e.g. "Name" or "#name") get that row's value. One selected frame with repeated children
// (a list, a table, a grid of cards) uses the children as rows.
async function fillRows(columns, order) {
  var names = columns.map(function (c) { return normalise(c.name); });
  var rowCount = columns.reduce(function (m, c) { return Math.max(m, c.values.length); }, 0);
  var sel = figma.currentPage.selection.slice();
  var rows = sel;
  if (sel.length === 1 && 'children' in sel[0] && sel[0].children.length > 1) {
    var direct = sel[0].children.filter(function (c) {
      return c.type === 'TEXT' && names.indexOf(normalise(c.name)) !== -1;
    });
    if (!direct.length) rows = sel[0].children.filter(function (c) { return c.visible; });
  }
  rows = rows.slice().sort(readingOrder);
  if (!rows.length) return notify('Select the frames to fill, one per row.', true);

  var rowIndex = picker(Array.from({ length: rowCount }, function (_, k) { return k; }), order);
  var done = 0, skipped = 0, matched = false;
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];
    var idx = rowIndex();
    var layers = row.type === 'TEXT' ? [row] : ('findAll' in row ? row.findAll(function (n) { return n.type === 'TEXT'; }) : []);
    for (var l = 0; l < layers.length; l++) {
      var col = names.indexOf(normalise(layers[l].name));
      if (col === -1) continue;
      matched = true;
      var value = columns[col].values[idx];
      if (value === undefined || value === null) continue;
      if (await setText(layers[l], value)) done++; else skipped++;
    }
  }
  if (!matched) {
    return notify('No layer names match your columns. Rename text layers to a column name, like "' + columns[0].name + '".', true);
  }
  notify(plural(rows.length, 'row') + ' filled, ' + plural(done, 'layer') + (skipped ? ', ' + skipped + ' skipped (missing font)' : ''));
}

async function fillImages(images, order) {
  var targets = imageTargets();
  if (!targets.length) return notify('Select shapes or frames to put the images in.', true);
  var hashes = images.map(function (bytes) { return figma.createImage(bytes).hash; });
  var next = picker(hashes, order);
  targets.forEach(function (node) {
    node.fills = [{ type: 'IMAGE', imageHash: next(), scaleMode: 'FILL' }];
  });
  notify(plural(targets.length, 'layer') + ' filled');
}

function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

function notify(text, isError) {
  figma.notify(text, { error: !!isError, timeout: 2500 });
}

// ---------- messages ----------

figma.ui.onmessage = async function (msg) {
  try {
    if (msg.type === 'ready') {
      await sendDatasets();
      sendSelection();
    } else if (msg.type === 'save') {
      var err = await saveDataset(msg.dataset);
      if (err) notify(err, true);
      else notify('Saved "' + msg.dataset.name + '"');
      await sendDatasets();
    } else if (msg.type === 'delete') {
      await deleteDataset(msg.id, msg.scope);
      await sendDatasets();
    } else if (msg.type === 'fill-text') {
      await fillText(msg.values, msg.order);
    } else if (msg.type === 'fill-rows') {
      await fillRows(msg.columns, msg.order);
    } else if (msg.type === 'fill-images') {
      await fillImages(msg.images, msg.order);
    }
  } catch (e) {
    notify('Something went wrong: ' + (e && e.message ? e.message : e), true);
  }
};

figma.on('selectionchange', sendSelection);
figma.on('currentpagechange', sendSelection);
