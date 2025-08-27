// ==========================
// Script.js - Full version
// ==========================
const PERMISSIONS = {
  Agents: [9, 45],
  CommercialManagers: [29, 1, 19],
};

const tableColumns = [
  "NO",
  "BARCODE",
  "PRODUCT NAME",
  "ACTIVE INGREDIENT",
  "QUANTITY",
  "PRICE_1",
  "TARGET_PRICE",
  "LAST_PRICE",
  "TOTAL",
  "EXP_DATE",
  "COMPANY",
  "ORIGIN",
  "MARKET_SHARES",
  "CUSTOMER_RESPONSE",
  "CLASSIFICATION",
  "CUSTOMER_NOTE",
  "MF",
  "PURCHASE_PRICE",
  "TAX",
  "PURCHASE_WITH_TAX",
  "PROFIT_PERCENTAGE",
  "PROFIT_UNIT",
  "TOTAL_PROFIT",
  "SELLING_PRICE",
  "CONVERSION",
  "SELLING_PRICE_TL",
  "SELLING_PRICE_USD"
];


const visibleColumns = {
  Agents: [
    "NO", "BARCODE", "PRODUCT NAME", "ACTIVE INGREDIENT",
    "QUANTITY", "PRICE_1", "TARGET_PRICE", "LAST_PRICE", "TOTAL",
    "EXP_DATE", "COMPANY", "ORIGIN",
    "MARKET_SHARES", "CUSTOMER_RESPONSE", "CLASSIFICATION", "CUSTOMER_NOTE"
  ],
  CommercialManagers: tableColumns // full list
};

const editableFields = {
  Agents: [
    "QUANTITY",
    "MARKET_SHARES",
    "CUSTOMER_RESPONSE",
    "CLASSIFICATION",
    "CUSTOMER_NOTE",
    "COMPANY",
    "ORIGIN",
  ],
  CommercialManagers: [
    "LAST_PRICE",
    "TARGET_PRICE",
    "EXP_DATE",
    "MF",
    "PURCHASE_PRICE",
    "TAX",
    "PURCHASE_WITH_TAX",
    "PROFIT_PERCENTAGE",
    "SELLING_PRICE",
    "CONVERSION",
    "SELLING_PRICE_TL",
    "SELLING_PRICE_USD",
    "QUANTITY",
    "TARGET_PRICE",
    "MARKET_SHARES",
    "CUSTOMER_RESPONSE",
    "CLASSIFICATION",
    "CUSTOMER_NOTE",
    "COMPANY",
    "ORIGIN",
    "PROFIT_UNIT"
  ],

};

let currentUserId = null;
let currentUserRole = null;
let dealId = null;
let estimateId = null; // ✅ Requirement #5: Estimate ID variable
let productRows = [];
let productCache = {};
let baseApiUrl = "https://kwesi.bitrix24.com/rest/9/v9v8uoh01tpi6crt/";
let globalSellingTL = null;
let globalSellingUSD = null;
let globalTaxPercent = 0;
let globalProfitPercentage = 0;
let globalConversion = 30.5;
let globalCurrency = "USD"; // "USD" or "TL"

function callBitrixMethod(method, params) {
  return new Promise((resolve, reject) => {
    if (typeof BX24 === "undefined") {
      console.warn("BX24 not available - simulating call to", method);
      resolve({ error: () => false, data: () => ({}) });
      return;
    }

    BX24.callMethod(method, params, function (result) {
      if (result.error()) reject(result.error());
      else resolve(result);
    });
  });
}

function getDealIdFromUrl() {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get("deal_id") || null;
}

async function getDealId() {
  return new Promise((resolve) => {
    if (typeof BX24 !== "undefined") {
      BX24.init(() => {
        try {
          const placementInfo = BX24.placement?.info?.();
          const id = placementInfo?.options?.ID;
          if (id) {
            resolve(id.toString());
            return;
          }
        } catch (e) {
          console.warn("BX24 placement info error:", e);
        }

        const urlId = getDealIdFromUrl();
        if (urlId) {
          resolve(urlId);
          return;
        }

        // If no ID found, prompt user
        const manualId = prompt("No deal ID detected. Please enter the deal ID manually:");
        if (manualId && !isNaN(manualId)) {
          resolve(manualId.toString());
        } else {
          alert("Invalid deal ID. Please refresh the page and try again.");
          resolve(null);
        }
      });
    } else {
      const urlId = getDealIdFromUrl();
      if (urlId) {
        resolve(urlId);
      } else {
        // If no ID found, prompt user
        const manualId = prompt("No deal ID detected. Please enter the deal ID manually:");
        if (manualId && !isNaN(manualId)) {
          resolve(manualId.toString());
        } else {
          alert("Invalid deal ID. Please refresh the page and try again.");
          resolve(null);
        }
      }
    }
  });
}

function getCurrentUserId() {
  return new Promise((resolve, reject) => {
    if (typeof BX24 === "undefined") {
      // For local testing - fallback
      console.warn("BX24 not available - getCurrentUserId will return 9 (dev).");
      resolve(9);
      return;
    }

    BX24.callMethod("user.current", {}, (res) => {
      if (res.error()) return reject(res.error());
      resolve(parseInt(res.data().ID));
    });
  });
}

function determineUserRole() {
  if (PERMISSIONS.Agents.includes(currentUserId)) return "Agents";
  if (PERMISSIONS.CommercialManagers.includes(currentUserId))
    return "CommercialManagers";
  return null;
}

async function checkForSavedData(entityId) {
  try {
    // Try to get data from deal's custom field
    const dealResponse = await callBitrixMethod("crm.deal.get", {
      id: entityId,
      select: ["UF_CRM_1755359574"] // New custom field
    });

    if (dealResponse.error()) {
      throw dealResponse.error();
    }

    const dealData = dealResponse.data();
    const customFieldData = dealData.UF_CRM_1755359574;

    if (customFieldData && customFieldData.trim() !== "") {
      //console.log("Found deal data in custom field UF_CRM_1755359574");
      return JSON.parse(customFieldData);
    }

    //console.log("No saved data found in custom fields");
    return null;

  } catch (error) {
    console.error("Error checking for saved data:", error);
    if (error.message.includes("Not found")) {
      //console.log("Entity not found");
      return null;
    }
    if (error.message.includes("Access denied")) {
     // console.log("Access denied to entity");
      return null;
    }
    throw error;
  }
}

async function loadSavedData(savedData) {
  console.log(savedData);
  productRows = [];

  for (let idx = 0; idx < savedData.length; idx++) {
    const item = savedData[idx];
    let sectionName = "";

    try {
      const productId = item.PRODUCT_ID;
      if (productId) {
        const productDetails = await callBitrixMethod("crm.product.get", {
          id: productId,
        });
        const productData = productDetails.data();
        const sectionId = productData.SECTION_ID;
        if (sectionId) {
          sectionName = await getSectionName(sectionId);
        }
        productCache[productId] = productData;
        item.BARCODE = productData.XML_ID || item.BARCODE;
        item.COMPANY = productData.DESCRIPTION || item.COMPANY;
      }
    } catch (err) {
      console.warn(
        `Error fetching section or product for saved data row ${idx}:`,
        err
      );
    }

    productRows.push({
      "NO": idx + 1,
      "BARCODE": item.BARCODE || item["#"] || "",
      "PRODUCT NAME": item.NAME || item.PRODUCT_NAME || "",
      "ACTIVE INGREDIENT": item.ACTIVE_INGREDIENT || sectionName || "",
      "QUANTITY": item.QUANTITY || 0,
      "PRICE_1": item.PRICE_1 || 0,
      "TARGET_PRICE": item.TARGET_PRICE || 0,
      "LAST_PRICE": item.LAST_PRICE || 0,
      "TOTAL": item.TOTAL || 0,
      "EXP_DATE": item.EXP_DATE || "",
      "COMPANY": item.COMPANY || "",
      "ORIGIN": item.ORIGIN || "",
      "MARKET_SHARES": item.MARKET_SHARES || "",
      "CUSTOMER_RESPONSE": item.CUSTOMER_RESPONSE || "",
      "CLASSIFICATION": item.CLASSIFICATION || "",
      "CUSTOMER_NOTE": item.CUSTOMER_NOTE || "",
      "MF": item.MF || "",
      "PURCHASE_PRICE": item.PURCHASE_PRICE || 0,
      "TAX": item.TAX || 0,
      "PURCHASE_WITH_TAX": item.PURCHASE_WITH_TAX || 0,
      "PROFIT_PERCENTAGE": item.PROFIT_PERCENTAGE || 0,
      "PROFIT_UNIT": item.PROFIT_UNIT || 0,
      "TOTAL_PROFIT": item.TOTAL_PROFIT || 0,
      "SELLING_PRICE": item.SELLING_PRICE || 0,
      "CONVERSION": item.CONVERSION || 0,
      "SELLING_PRICE_TL": item.SELLING_PRICE_TL || 0,
      "SELLING_PRICE_USD": item.SELLING_PRICE_USD || 0,
      "PRODUCT_ID": item.PRODUCT_ID || 0,
    });
  }

  console.log("Loaded saved product rows:", productRows);
  productRows.forEach((_, idx) => recalcRow(idx));
}

async function loadFreshData() {
  try {
    const response = await callBitrixMethod("crm.deal.productrows.get", {
      id: dealId,
    });
    const rows = response.data() || [];
    console.log(rows);
    productRows = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const item = rows[idx];
      let sectionName = "";
      try {
        if (item.PRODUCT_ID) {
          const productDetails = await callBitrixMethod("crm.product.get", {
            id: item.PRODUCT_ID,
          });
          const productData = productDetails.data();
          console.log(productData);
          const sectionId = productData.SECTION_ID;
          console.log(sectionId);
          if (sectionId) {
            sectionName = await getSectionName(sectionId);
          }
        }
      } catch (err) {
        console.warn(`Error getting section for product ${item.PRODUCT_ID}:`, err);
      }

      productRows.push({
        "NO": idx + 1,
        "BARCODE": "",
        "PRODUCT NAME": item.PRODUCT_NAME || "",
        "ACTIVE INGREDIENT": sectionName || "",
        "QUANTITY": item.QUANTITY || 0,
        "PRICE_1": item.PRICE || 0,
        "TARGET_PRICE": "",
        "LAST_PRICE": item.PRICE || 0,
        "TOTAL": 0,
        "EXP_DATE": "",
        "COMPANY": "",
        "ORIGIN": "",
        "MARKET_SHARES": "",
        "CUSTOMER_RESPONSE": "",
        "CLASSIFICATION": "",
        "CUSTOMER_NOTE": "",
        "MF": "",
        "PURCHASE_PRICE": 0,
        "TAX": 0,
        "PURCHASE_WITH_TAX": 0,
        "PROFIT_PERCENTAGE": 0,
        "PROFIT_UNIT": 0,
        "TOTAL_PROFIT": 0,
        "SELLING_PRICE": 0,
        "CONVERSION": 0,
        "SELLING_PRICE_TL": 0,
        "SELLING_PRICE_USD": 0,
        "PRODUCT_ID": item.PRODUCT_ID || 0,
      });
    }

    await fetchProductDetails(); // populate productCache & fill missing fields
    // Recalculate after fetching details
    productRows.forEach((_, idx) => recalcRow(idx));
  } catch (error) {
    console.error("Error loading fresh data:", error);
    throw error;
  }
}

async function getSectionName(sectionId) {
  const url = `${baseApiUrl}crm.productsection.get.json?ID=${sectionId}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    const sectionName = data.result?.NAME;
    //console.log(sectionName);
    return sectionName;
  } catch (error) {
    console.error("Error fetching section name:", error);
    return null;
  }
}

async function fetchProductDetails() {
  const promises = productRows.map((row) => {
    const productId = row.PRODUCT_ID;
    if (!productId) return Promise.resolve();
    if (productCache[productId]) {
      // update row from cache
      row.BARCODE = productCache[productId].XML_ID || row.BARCODE;
      row.COMPANY = productCache[productId].DESCRIPTION || row.COMPANY;
      return Promise.resolve();
    }
    return callBitrixMethod("crm.product.get", { id: productId }).then(
      (res) => {
        const pd = res.data() || {};
        productCache[productId] = pd;
        row.BARCODE = pd.XML_ID || row.BARCODE;
        row.COMPANY = pd.DESCRIPTION || row.COMPANY;
      }
    ).catch((e) => {
      console.warn("Failed getting product details for", productId, e);
    });
  });
  await Promise.all(promises);
}

// ✅ Decide which columns are visible for the logged-in user
async function getVisibleColumns() {
  try {
    const userId = await getCurrentUserId();
    const commercialIds = PERMISSIONS.CommercialManagers;

    if (commercialIds.includes(userId)) {
     // console.log("✅ User is Commercial Manager → Full columns");
      return visibleColumns.CommercialManagers;
    } else {
     // console.log("✅ User is Agent → Limited columns");
      return visibleColumns.Agents;
    }
  } catch (err) {
    console.error("Error determining visible columns:", err);
    return visibleColumns.Agents; // fallback
  }
}

// ✅ Build table header dynamically
async function renderTableHeader() {
  const cols = await getVisibleColumns();
  const thead = document.querySelector("#dynamicTable thead tr");
  thead.innerHTML = ""; // clear old headers

  cols.forEach((col) => {
    const th = document.createElement("th");
    th.textContent = col;
    thead.appendChild(th);
  });
}

// ✅ Build table body dynamically
async function renderTableBody(data) {
  const cols = await getVisibleColumns();
  const tbody = document.querySelector("#dynamicTableBody");
  tbody.innerHTML = ""; // clear old rows

  data.forEach((row) => {
    const tr = document.createElement("tr");
    cols.forEach((col) => {
      const td = document.createElement("td");
      td.textContent = row[col] ?? ""; // fallback if missing
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

// renderCompleteTable builds the table based on productRows and visible columns
async function renderCompleteTable() {
  const tableContainer = document.querySelector('.table-responsive');
  if (!tableContainer) return;

  const cols = await getVisibleColumns(); // role-based columns

  // Build table
  tableContainer.innerHTML = `
    <table id="yourTableId" class="display nowrap table table-bordered table-hover" style="width:100%" cellspacing="0">
      <thead>
        <tr class="table-header-row">
          ${cols.map((col) => {
    const isProductName = col === 'PRODUCT NAME';
    return `
              <th class="table-header-cell ${isProductName ? 'sticky-col' : ''}" 
                  style="width: ${isProductName ? '250px' : '150px'};
                         ${isProductName ? 'position: sticky; left: 0; z-index: 20;' : ''}">
                ${col.replace(/_/g, ' ')}
              </th>`;
  }).join('')}
        </tr>
      </thead>
      <tbody id="dynamicTableBody"></tbody>
    </table>
  `;

  const tbody = document.getElementById('dynamicTableBody');
  tbody.innerHTML = '';

  productRows.forEach((row, rowIndex) => {
    const tr = document.createElement('tr');
    tr.className = 'product-data-row';
    tr.setAttribute('data-row-id', rowIndex);

    cols.forEach((key) => {
      const isProductName = key === 'PRODUCT NAME';
      const td = document.createElement('td');
      td.className = `table-data-cell ${isProductName ? 'sticky-col' : ''}`;
      td.setAttribute('data-row', rowIndex);
      td.setAttribute('data-key', key);
      td.style.width = isProductName ? '250px' : '150px';

      // Format value
      let displayValue = row[key];
      if (displayValue === undefined || displayValue === null) {
        displayValue = '';
      } else if (typeof displayValue === 'number') {
        if (['QUANTITY'].includes(key)) {
          displayValue = Number.isInteger(displayValue) ? displayValue : displayValue.toFixed(2);
        } else if (['PRICE_1', 'TOTAL', 'SELLING_PRICE_TL', 'SELLING_PRICE_USD'].includes(key)) {
          displayValue = displayValue.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          });
        }
      } else if (key === 'EXP_DATE' && displayValue) {
        const date = new Date(displayValue);
        if (!isNaN(date)) {
          displayValue = date.toLocaleDateString();
        }
      }

      td.textContent = displayValue;

      // Right-align numbers
      if (['QUANTITY', 'PRICE_1', 'TOTAL', 'SELLING_PRICE_TL', 'SELLING_PRICE_USD'].includes(key)) {
        td.style.textAlign = 'right';
      }

      // Editable
      if (editableFields[currentUserRole]?.includes(key)) {
        td.ondblclick = handleCellDblClick;
        td.classList.add('editable-cell');
      }

      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  // ✅ Pass cols to initializeDataTable
  initializeDataTable(cols);
}

function initializeDataTable(cols = []) {
  const $table = $("#yourTableId");

  // Destroy existing DataTable
  if ($.fn.DataTable.isDataTable("#yourTableId")) {
    $table.DataTable().destroy();
  }

  // Handle empty case safely
  if (!Array.isArray(cols) || cols.length === 0) {
    console.warn("⚠️ No columns provided to DataTable init");
    return;
  }

  // Dynamic indexes
  const productNameIndex = cols.indexOf("PRODUCT NAME");
  const rightAlignCols = [];
  ["QUANTITY", "PRICE_1", "TOTAL", "SELLING_PRICE_TL", "SELLING_PRICE_USD"].forEach(field => {
    const idx = cols.indexOf(field);
    if (idx !== -1) rightAlignCols.push(idx);
  });

  // Init DataTable
  $table.DataTable({
    scrollX: true,
    responsive: false,
    autoWidth: false,
    ordering: true,
    dom: "Bfrtip", // 👈 "B" adds buttons section
    buttons: [
      {
        extend: 'excelHtml5',
        text: '📥 Export Excel',
        className: 'btn btn-success rounded-lg shadow-md',
        title: 'Exported_Data',
        exportOptions: {
          columns: ':visible' // export only visible columns
        }
      }
    ],
    columnDefs: [
      {
        targets: '_all',
        width: "150px",
        className: 'text-center'
      },
      ...(productNameIndex !== -1 ? [{
        targets: productNameIndex,
        width: "250px",
        className: 'sticky-col'
      }] : []),
      {
        targets: rightAlignCols,
        className: 'text-right'
      }
    ],
    initComplete: function () {
      this.api().columns().header().to$()
        .addClass('custom-th')
        .css({
          'background': 'linear-gradient(135deg, #2d3748 0%, #4a5568 100%)',
          'color': 'white',
          'font-weight': '600',
          'white-space': 'nowrap'
        });

      $('th.sticky-col, td.sticky-col').css({
        'position': 'sticky',
        'left': '0',
        'z-index': '15',
        'background': 'white',
        'box-shadow': '2px 0 8px rgba(0,0,0,0.1)'
      });

      $('th.sticky-col').css({
        'z-index': '20',
        'background': 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)'
      });
    },
    drawCallback: function () {
      $('th.sticky-col').css({
        'background': 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
        'color': 'white'
      });
    }
  });
}



function verifyFieldMappings() {
  const sample = productRows[0];
  if (!sample) return;

  // Create mapping between table columns and actual keys
  const columnMappings = {
    "PRODUCT NAME": ["productName", "NAME", "PRODUCT_NAME"],
    "ACTIVE INGREDIENT": ["activeIngredient", "ACTIVE_INGREDIENT"],
    // Add other mappings as needed
  };

  const issues = tableColumns.map(col => {
    const possibleKeys = columnMappings[col] || [col];
    const exists = possibleKeys.some(key => sample.hasOwnProperty(key));
    return exists ? null : col;
  }).filter(Boolean);

  if (issues.length > 0) {
    console.warn("Potential missing fields:", issues);
  }
}

function safeNum(v, fieldName) {
  if (fieldName === "CONVERSION") {
    return v;
  }
  const n = parseFloat(v);
  return isFinite(n) ? n : 0;
}

function recalcRow(index) {
  const row = productRows[index];
  if (!row) return;

  // Ensure all numeric values are properly parsed
  row.PURCHASE_PRICE = safeNum(row.PURCHASE_PRICE);
  row.QUANTITY = safeNum(row.QUANTITY);
  row.PRICE_1 = safeNum(row.PRICE_1);
  row.LAST_PRICE = safeNum(row.LAST_PRICE);
  row.CONVERSION = safeNum(row.CONVERSION) || globalConversion;

  // ✅ Tax calculation - use row-specific tax or fallback to global
  const taxRate = safeNum(row.TAX) || globalTaxPercent;
  row.PURCHASE_WITH_TAX = roundTo(
    row.PURCHASE_PRICE * (1 + taxRate / 100),
    2
  );

  // ✅ Profit calculation - use row-specific profit percentage or fallback to global
  const profitRate = safeNum(row.PROFIT_PERCENTAGE) || globalProfitPercentage;

  // Calculate selling price based on purchase price with tax + profit
  let baseSelling = row.SELLING_PRICE || row.PRICE_1 || row.SELLING_PRICE_TL;
  if (!baseSelling || baseSelling <= 0) {
    baseSelling = row.PURCHASE_WITH_TAX * (1 + profitRate / 100);
  }
  baseSelling = roundTo(baseSelling, 2);

  // Update all selling price fields to maintain consistency
  row.SELLING_PRICE = baseSelling;
  row.SELLING_PRICE_TL = baseSelling;
  row.PRICE_1 = baseSelling;

  // ✅ Conversion rate calculation - this is the key part for requirement #3
  row.SELLING_PRICE_USD = roundTo(
    row.SELLING_PRICE_TL / row.CONVERSION,
    2
  );

  // ✅ Profit calculations
  row.PROFIT_UNIT = roundTo(
    row.SELLING_PRICE_TL - row.PURCHASE_WITH_TAX,
    2
  );

  row.TOTAL_PROFIT = roundTo(
    row.PROFIT_UNIT * row.QUANTITY,
    2
  );

  // Total calculation
  row.TOTAL = roundTo(
    (row.PRICE_1 || row.LAST_PRICE || 0) * row.QUANTITY,
    2
  );
}


function recalcAllRows() {
  productRows.forEach((_, idx) => recalcRow(idx));
  renderCompleteTable();
}

function attachGlobalInputs() {
  const taxEl = document.getElementById("globalTax");
  const profitEl = document.getElementById("globalProfitPercentage");
  const convEl = document.getElementById("globalConversion");
  const currencyEl = document.getElementById("globalCurrency");

  // Initialize values from inputs on page load
  if (taxEl) {
    globalTaxPercent = parseFloat(taxEl.value) || 0;
    taxEl.addEventListener("input", function () {
      globalTaxPercent = parseFloat(this.value) || 0;

      // ✅ Apply global tax to all rows that don't have individual tax values
      // This ensures tax calculations are properly updated
      productRows.forEach((row, idx) => {
        if (!row.TAX || row.TAX === 0) {
          row.TAX = globalTaxPercent;
        }
        // ✅ Recalculate row with new tax rate
        // This will update: PURCHASE_WITH_TAX, PROFIT_UNIT, TOTAL_PROFIT, SELLING_PRICE_USD
        recalcRow(idx);
      });

      renderCompleteTable();
    });
  }

  if (profitEl) {
    // Set initial value from input (or default to 10)
    globalProfitPercentage = parseFloat(profitEl.value) || 10;
    // Update the input field to show the initial value
    profitEl.value = globalProfitPercentage;

    profitEl.addEventListener("input", function () {
      globalProfitPercentage = parseFloat(this.value) || 10;

      // ✅ Apply global profit percentage to all rows that don't have individual values
      // This ensures profit calculations are properly updated
      productRows.forEach((row, idx) => {
        if (!row.PROFIT_PERCENTAGE || row.PROFIT_PERCENTAGE === 0) {
          row.PROFIT_PERCENTAGE = globalProfitPercentage;
        }
        // ✅ Recalculate row with new profit percentage
        // This will update: SELLING_PRICE, SELLING_PRICE_TL, PROFIT_UNIT, TOTAL_PROFIT, SELLING_PRICE_USD
        recalcRow(idx);
      });

      renderCompleteTable();
    });
  }

  if (convEl) {
    globalConversion = parseFloat(convEl.value) || 30.5;
    convEl.addEventListener("input", function () {
      globalConversion = parseFloat(this.value) || 30.5;

      // ✅ Requirement #3: Apply new conversion rate to every row
      // This will automatically recalculate SELLING_PRICE_USD for all products
      productRows.forEach((row, idx) => {
        // Update conversion rate for the row
        row.CONVERSION = globalConversion;

        // ✅ Recalculate the entire row including:
        // - Tax calculations (PURCHASE_WITH_TAX)
        // - Profit calculations (PROFIT_UNIT, TOTAL_PROFIT)
        // - USD prices (SELLING_PRICE_USD)
        recalcRow(idx);
      });

      // Refresh the table to show updated values
      renderCompleteTable();
    });
  }

  if (currencyEl) {
    // Convert numeric value to currency name
    const getCurrencyName = (value) => {
      return value === "2" ? "TL" : "USD";
    };

    globalCurrency = getCurrencyName(currencyEl.value) || "USD";
    currencyEl.addEventListener("input", function () {
      globalCurrency = getCurrencyName(this.value) || "USD";
     // console.log(`Currency changed to: ${globalCurrency} (value: ${this.value})`);

      // You can add logic here to handle currency changes
      // For example, recalculate prices or update display

      // Refresh the table to show updated values
      renderCompleteTable();
    });
  }
}

function roundTo(num, decimals) {
  if (!isFinite(num)) return 0;
  const factor = Math.pow(10, decimals || 2);
  return Math.round(num * factor) / factor;
}

function handleCellDblClick(e) {
  const td = e.target;
  const rowIndex = parseInt(td.getAttribute("data-row"));
  const key = td.getAttribute("data-key");

  if (td.querySelector("input") || td.querySelector("select")) return;

  if (!currentUserRole) {
    console.warn("User has no role assigned - editing disabled.");
    return;
  }

  const allowed = editableFields[currentUserRole]?.includes(key);
  if (!allowed) {
    console.warn(`User not allowed to edit field: ${key}`);
    return;
  }

  const oldValue = td.textContent;
  let input;

  // Currency is now handled at document level, not product level

  // Predefined dropdown options
  const noteOptions = [
    "Limited to the market",
    "Out of stock",
    "In production",
    "Special offer price",
    "Stock",
    "Alternative"
  ];

  const customerResponseOptions = [
    "Confirmed",
    "Unconfirmed",
    "Under Review",
    "Target Price"
  ];

  const classificationOptions = [
    "Exportable",
    "No Exportable"
  ];

  // Swap CUSTOMER_NOTE and MARKET_SHARES behavior
  if (key === "MARKET_SHARES" || key === "CUSTOMER_RESPONSE" || key === "CLASSIFICATION") {
    input = document.createElement("select");
    input.className = "form-control";
    let optionsList = [];

    if (key === "MARKET_SHARES") optionsList = noteOptions;
    if (key === "CUSTOMER_RESPONSE") optionsList = customerResponseOptions;
    if (key === "CLASSIFICATION") optionsList = classificationOptions;

    optionsList.forEach(optionText => {
      const option = document.createElement("option");
      option.value = optionText;
      option.textContent = optionText;
      if (optionText === oldValue) option.selected = true;
      input.appendChild(option);
    });

  } else if (key === "EXP_DATE") {
    input = document.createElement("input");
    input.type = "date";
    if (oldValue && oldValue.match(/^\d{4}-\d{2}-\d{2}$/)) {
      input.value = oldValue;
    } else if (oldValue) {
      const d = new Date(oldValue);
      if (!isNaN(d)) input.value = d.toISOString().slice(0, 10);
    }
  } else if ([
    "QUANTITY", "PRICE_1", "TARGET_PRICE", "LAST_PRICE", "TOTAL",
    "PURCHASE_PRICE", "TAX", "PURCHASE_WITH_TAX", "PROFIT_PERCENTAGE", "SELLING_PRICE", "CONVERSION",
    "SELLING_PRICE_TL", "SELLING_PRICE_USD", "PROFIT_UNIT", "TOTAL_PROFIT"
  ].includes(key)) {
    input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.value = oldValue || 0;
  } else {
    input = document.createElement("input");
    input.type = "text";
    input.value = oldValue || "";
  }

  td.textContent = "";
  td.appendChild(input);
  input.focus();

  input.addEventListener("keydown", function (evt) {
    if (evt.key === "Enter") saveEdit();
  });
  input.addEventListener("blur", saveEdit);

  function saveEdit() {
    let newValue = (input.tagName === "SELECT") ? input.value : input.value;

    if ([
      "QUANTITY", "PRICE_1", "TARGET_PRICE", "LAST_PRICE", "TOTAL",
      "PURCHASE_PRICE", "TAX", "PURCHASE_WITH_TAX", "PROFIT_PERCENTAGE", "SELLING_PRICE", "CONVERSION",
      "SELLING_PRICE_TL", "SELLING_PRICE_USD", "PROFIT_UNIT", "TOTAL_PROFIT"
    ].includes(key)) {
      newValue = newValue === "" ? 0 : parseFloat(newValue);
    }

    // ✅ Save into productRows
    productRows[rowIndex][key] = newValue;

    // 🔄 Keep PRICE_1, SELLING_PRICE, SELLING_PRICE_TL in sync
    if (["PRICE_1", "SELLING_PRICE", "SELLING_PRICE_TL"].includes(key)) {
      productRows[rowIndex].PRICE_1 = newValue;
      productRows[rowIndex].SELLING_PRICE = newValue;
      productRows[rowIndex].SELLING_PRICE_TL = newValue;
    }

    // ✅ Special handling for TAX and PROFIT_PERCENTAGE fields
    if (key === "TAX" || key === "PROFIT_PERCENTAGE") {
      // When tax or profit percentage changes, we need to recalculate the entire row
      // This ensures all dependent fields are updated correctly
     // console.log(`🔄 ${key} changed to ${newValue} - recalculating entire row`);
    }

    // ✅ Recalculate row (will update SELLING_PRICE_USD automatically)
    recalcRow(rowIndex);

    // ✅ Re-render table
    renderCompleteTable();
  }
}

function prepareDataForSave(rawData) {
  if (!Array.isArray(rawData)) {
    console.error("Invalid input to prepareDataForSave");
    return [];
  }

  return rawData.map((item) => ({
    BARCODE: item.BARCODE || "",
    NAME: item["PRODUCT NAME"] || item.PRODUCT_NAME || "", // handle both cases
    ACTIVE_INGREDIENT: item.ACTIVE_INGREDIENT || "",
    QUANTITY: safeNum(item.QUANTITY, "QUANTITY"),
    PRICE_1: safeNum(item.PRICE_1, "PRICE_1"),
    TARGET_PRICE: safeNum(item.TARGET_PRICE, "TARGET_PRICE"),
    LAST_PRICE: safeNum(item.LAST_PRICE, "LAST_PRICE"),
    TOTAL: safeNum(item.TOTAL, "TOTAL"),
    EXP_DATE: item.EXP_DATE || "",
    COMPANY: item.COMPANY || "",
    ORIGIN: item.ORIGIN || "",
    MARKET_SHARES: item.MARKET_SHARES || "",
    CUSTOMER_RESPONSE: item.CUSTOMER_RESPONSE || "",
    CLASSIFICATION: item.CLASSIFICATION || "",
    CUSTOMER_NOTE: item.CUSTOMER_NOTE || "",
    MF: item.MF || "",
    PURCHASE_PRICE: safeNum(item.PURCHASE_PRICE, "PURCHASE_PRICE"),
    TAX: safeNum(item.TAX, "TAX"),
    PURCHASE_WITH_TAX: safeNum(item.PURCHASE_WITH_TAX, "PURCHASE_WITH_TAX"),
    PROFIT_PERCENTAGE: safeNum(item.PROFIT_PERCENTAGE, "PROFIT_PERCENTAGE"),
    SELLING_PRICE: safeNum(item.SELLING_PRICE, "SELLING_PRICE"),
    CONVERSION: safeNum(item.CONVERSION, "CONVERSION"),
    SELLING_PRICE_TL: safeNum(item.SELLING_PRICE_TL, "SELLING_PRICE_TL"),
    SELLING_PRICE_USD: safeNum(item.SELLING_PRICE_USD, "SELLING_PRICE_USD"),
    PROFIT_UNIT: safeNum(item.PROFIT_UNIT, "PROFIT_UNIT"),
    TOTAL_PROFIT: safeNum(item.TOTAL_PROFIT, "TOTAL_PROFIT"),
    PRODUCT_ID: safeNum(item.PRODUCT_ID, "PRODUCT_ID"),
    NO: safeNum(item.NO, "NO") || 0, // keep row order index if needed
  }));
}

async function updateDealStage(dealId, newStage) {
  try {
    const payload = {
      id: parseInt(dealId),
      fields: {
        STAGE_ID: newStage,
      },
    };

    const response = await fetch(baseApiUrl + "crm.deal.update.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (result.result === true || result.result === 1) {
      //console.log(`✅ Deal stage successfully updated to: ${newStage}`);
      return true;
    } else {
      console.error("❌ Failed to update deal stage:", result);
      return false;
    }
  } catch (error) {
    console.error("🚨 Stage update error:", error);
    return false;
  }
}

async function saveDataToBitrix(dealId) {
  if (!dealId || isNaN(parseInt(dealId))) {
    console.error("Deal ID is invalid:", dealId);
    alert("Deal ID is invalid or missing.");
    return;
  }

  if (!Array.isArray(productRows) || productRows.length === 0) {
    alert("No data to save.");
    return;
  }

  // Copy the current in-memory rows
  const rawData = productRows.map((r) => ({ ...r }));
  //console.log("🔄 Raw Data:", rawData);

  // Normalize/clean before saving
  const preparedData = prepareDataForSave(rawData);
//  console.log("📦 Prepared Data:", preparedData);

  const payload = {
    id: parseInt(dealId),
    fields: {
      UF_CRM_1755359574: JSON.stringify(preparedData), // custom field
    },
  };

  try {
    const response = await fetch(baseApiUrl + "crm.deal.update.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (result.result === true || result.result === 1) {
      //console.log("✅ Data successfully saved to deal", dealId);

      // ✅ Requirement #4: Automatically update deal stage to "Quotation Ready"
      const stageUpdateSuccess = await updateDealStage(dealId, "Quotation Ready");

      if (stageUpdateSuccess) {
        alert("✅ Data saved to Bitrix24 deal custom field.\n✅ Deal stage automatically updated to 'Quotation Ready'.");
      } else {
        alert("✅ Data saved to Bitrix24 deal custom field.\n⚠️ Deal stage update failed. Please update manually.");
      }
    } else {
      console.error("❌ Failed to save:", result);
      alert("❌ Save failed. Check console for details.");
    }
  } catch (error) {
    console.error("🚨 Save error:", error);
    alert("🚨 Unexpected error during save.");
  }
}

function initializeProductsTable(productsData) {
  // Destroy existing DataTable if it exists
  if ($.fn.DataTable.isDataTable('#productsTable')) {
    $('#productsTable').DataTable().destroy();
    $('#productsTable').empty();
  }

  // Format the data
  const formattedData = prepareProductsData(productsData);

  try {
    // Initialize DataTable
    $('#productsTable').DataTable({
      data: formattedData,
      columns: [
        { data: 'no', title: 'No.' },
        { data: 'productName', title: 'Product Name' },
        { data: 'qty', title: 'QTY' },
        { data: 'price', title: 'Price' },
        { data: 'targetPrice', title: 'Target Price' },
        { data: 'lastPrice', title: 'Last Price' },
        { data: 'total', title: 'Total' },
        { data: 'expDate', title: 'Exp Date' },
        { data: 'company', title: 'Company' },
        { data: 'origin', title: 'Origin' },
        { data: 'activeIngredient', title: 'Active Ingredient' },
        { data: 'classification', title: 'Classification' },
        { data: 'barcode', title: 'Barcode' }
      ],
      responsive: true,
      dom: 'Bfrtip',
      buttons: [
        {
          text: 'Export to Word',
          action: function () {
            exportAsWord(formattedData);
          }
        }
      ],
      initComplete: function () {
       // console.log('DataTable initialized with', formattedData.length, 'products');
      }
    });
  } catch (error) {
    console.error('Error initializing DataTable:', error);
  }
}

async function getEstimateId(dealId) {
  try {
    // ✅ Requirement #5: Fetch estimate ID linked to the deal
    const response = await fetch(`${baseApiUrl}crm.quote.list.json?filter[UF_CRM_688A3D5328508]=${dealId}&select[]=ID&select[]=TITLE`);
    const data = await response.json();

    if (data.result && data.result.length > 0) {
      // Return the most recent estimate ID
      const latestEstimate = data.result[data.result.length - 1];
     // console.log(`✅ Found estimate ID: ${latestEstimate.ID} for deal: ${dealId}`);
      return latestEstimate.ID;
    } else {
      //console.log(`ℹ️ No estimates found for deal: ${dealId}`);
      return null;
    }
  } catch (error) {
    console.error("Error fetching estimate ID:", error);
    return null;
  }
}

async function getAllEstimates(dealId) {
  try {
    // Fetch all estimates linked to the deal
    const response = await fetch(`${baseApiUrl}crm.quote.list.json?filter[UF_CRM_688A3D5328508]=${dealId}&select[]=ID&select[]=TITLE&select[]=STAGE_ID`);
    const data = await response.json();

    if (data.result && data.result.length > 0) {
      //console.log(`✅ Found ${data.result.length} estimates for deal: ${dealId}`);
      return data.result;
    } else {
      //console.log(`ℹ️ No estimates found for deal: ${dealId}`);
      return [];
    }
  } catch (error) {
    console.error("Error fetching estimates:", error);
    return [];
  }
}

async function getEstimateDetails(estimateId) {
  try {
    const response = await fetch(`${baseApiUrl}crm.quote.get.json?id=${estimateId}`);
    const data = await response.json();

    if (data.result) {
      return data.result;
    } else {
     // console.log(`ℹ️ No estimate details found for ID: ${estimateId}`);
      return null;
    }
  } catch (error) {
    console.error("Error fetching estimate details:", error);
    return null;
  }
}

async function populateEstimateDropdown(dealId) {
  try {
    const dropdown = document.getElementById('estimate-dropdown');
    if (!dropdown) {
      console.error('❌ Estimate dropdown not found');
      return;
    }

    // Clear existing options except the first one
    while (dropdown.children.length > 1) {
      dropdown.removeChild(dropdown.lastChild);
    }

    const estimates = await getAllEstimates(dealId);

    if (!estimates || estimates.length === 0) {
      const noOption = document.createElement('option');
      noOption.value = '';
      noOption.textContent = 'No estimates found';
      noOption.disabled = true;
      dropdown.appendChild(noOption);
      return;
    }

    // Add options for each estimate - showing only the ID
    estimates.forEach(estimate => {
      const option = document.createElement('option');
      option.value = estimate.ID;
      option.textContent = estimate.ID; // Only show the ID
      dropdown.appendChild(option);
    });

    // Set the first estimate as default
    if (estimates.length > 0) {
      estimateId = parseInt(estimates[0].ID);
      dropdown.value = estimateId;
     // console.log(`✅ Default Estimate ID set to: ${estimateId}`);
    }

    // Add change event listener
    dropdown.addEventListener('change', async function () {
      const selectedEstimateId = this.value;
      if (selectedEstimateId) {
        estimateId = parseInt(selectedEstimateId);
       // console.log(`✅ Estimate ID changed to: ${estimateId}`);

        // Refresh the product data for the new estimate
        await refreshProductDataForEstimate(estimateId);

        showNotification(`Estimate ${estimateId} selected - Data refreshed`, 'success', 2000);
      }
    });

  } catch (error) {
    console.error('❌ Error populating estimate dropdown:', error);
    showNotification('Error loading estimates', 'error', 3000);
  }
}

async function getDealDetailsForDocument(dealId) {
  const baseUrl = "https://kwesi.bitrix24.com/rest/9/v9v8uoh01tpi6crt";

  try {
    // 1️⃣ Get Deal
    const dealRes = await fetch(`${baseUrl}/crm.deal.get.json?id=${dealId}`);
    const dealData = await dealRes.json();
    const deal = dealData.result;

    if (!deal) throw new Error("Deal not found");

    // Extract custom fields from deal
    const dealInfo = {
      ID: deal.ID,
      TITLE: deal.TITLE,
      CURRENCY_ID: deal.CURRENCY_ID,
      BILL_TO: deal.UF_CRM_1755451644328 || "",
      SHIP_TO: deal.UF_CRM_1755451659848 || "",
      COUNTRY: deal.UF_CRM_1753009067 || "",
      DELIVERY_TERMS: deal.UF_CRM_1755451709237 || "",
      PAYMENT_TERMS: deal.UF_CRM_1755451720378 || "",
      VALID_FOR: deal.UF_CRM_1755451731539 || "",
      HS_CODE: deal.UF_CRM_1755451751761 || "",
      DELIVERY_TIME: deal.UF_CRM_1755451741379 || "",
      NOTES: deal.UF_CRM_1755451772635 || "",
      RESPONSIBLE_ID: deal.ASSIGNED_BY_ID || null
    };

    //console.log(dealInfo.RESPONSIBLE_ID);

    // 2️⃣ Get Responsible (Assigned By)
    let responsibleInfo = null;
    if (dealInfo.RESPONSIBLE_ID) {
      const userRes = await fetch(`${baseUrl}/user.get.json?FILTER[ID]=${dealInfo.RESPONSIBLE_ID}`);
      const userData = await userRes.json();
      if (userData.result && userData.result[0]) {
        const user = userData.result[0];
        responsibleInfo = `${user.NAME || ""} ${user.LAST_NAME || ""} (${user.ID})`.trim();
      }
    }

    //console.log(responsibleInfo);

    // 3️⃣ Get Company
    let companyInfo = null;
    if (deal.COMPANY_ID) {
      const companyRes = await fetch(`${baseUrl}/crm.company.get.json?id=${deal.COMPANY_ID}`);
      const companyData = await companyRes.json();
      if (companyData.result) {
        companyInfo = {
          ID: companyData.result.ID,
          TITLE: companyData.result.TITLE,
          EMAIL: (companyData.result.EMAIL && companyData.result.EMAIL[0]?.VALUE) || ""
        };
      }
    }

    // 4️⃣ Get Contact
    let contactInfo = null;
    if (deal.CONTACT_ID) {
      const contactRes = await fetch(`${baseUrl}/crm.contact.get.json?id=${deal.CONTACT_ID}`);
      const contactData = await contactRes.json();
      if (contactData.result) {
        contactInfo = {
          ID: contactData.result.ID,
          NAME: `${contactData.result.NAME || ""} ${contactData.result.LAST_NAME || ""}`.trim(),
          PHONE: (contactData.result.PHONE && contactData.result.PHONE[0]?.VALUE) || "",
          EMAIL: (contactData.result.EMAIL && contactData.result.EMAIL[0]?.VALUE) || ""
        };
      }
    }

    // 5️⃣ Return combined data
    return {
      DEAL_ID: dealInfo.ID,
      DEAL_TITLE: dealInfo.TITLE,
      BILL_TO: dealInfo.BILL_TO,
      SHIP_TO: dealInfo.SHIP_TO,
      COMPANY_NAME: `${companyInfo?.TITLE || ""} - ${contactInfo?.NAME || ""}`,
      COUNTRY: dealInfo.COUNTRY,
      TELEPHONE: contactInfo?.PHONE || "",
      EMAIL: `${companyInfo?.EMAIL || ""} - ${contactInfo?.EMAIL || ""}`,
      DELIVERY_TERMS: dealInfo.DELIVERY_TERMS,
      PAYMENT_TERMS: dealInfo.PAYMENT_TERMS,
      VALID_FOR: dealInfo.VALID_FOR,
      HS_CODE: dealInfo.HS_CODE,
      DELIVERY_TIME: dealInfo.DELIVERY_TIME,
      NOTES: dealInfo.NOTES,
      CONTACT_ID: contactInfo?.ID || null,
      RESPONSIBLE: responsibleInfo || ""
    };

  } catch (error) {
    console.error("Error fetching deal details:", error);
    return null;
  }
}

// Image loading is disabled as requested
async function loadLogoImage() {
  return fetch("assets/kwesi_logo.png")
    .then(res => res.blob())
    .then(blob => {
      return URL.createObjectURL(blob);
    });
}

async function loadStampImage() {
  return fetch("assets/stamp.png")
    .then(res => res.blob())
    .then(blob => {
      return URL.createObjectURL(blob);
    });
}

async function exportAsPdf() {
  try {
    showLoadingOverlay("Generating PDF...");

    // Create timestamp for file naming
    const timestamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15);

    // Get deal details first
    const dealDetails = await getDealDetailsForDocument(dealId);

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setFont('helvetica');

    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    const margin = 10;
    const contentWidth = pageWidth - (2 * margin);

    let yPosition = 15;

    // 1. Title Image
    try {
      const titleImg = await loadImage('./templates/kewsi_tittle .png');
      const imgWidth = contentWidth * 0.95;
      const imgHeight = (titleImg.height * imgWidth) / titleImg.width;
      const imgX = (pageWidth - imgWidth) / 2;
      doc.addImage(titleImg, 'PNG', imgX, yPosition, imgWidth, imgHeight);
      yPosition += imgHeight + 5;
    } catch (error) {
      console.warn("Could not load title image:", error);
      yPosition += 6;
    }

    // 2. Customer and Quotation Details Tables
    const tableWidth = (contentWidth / 2) - 5;
    const tableGap = 10;

    // Customer Details Table (Left)
    const customerHeaders = ['Field', 'Value'];
    const customerData = [
      ['BILL TO:', dealDetails?.BILL_TO || 'N/A'],
      ['SHIP TO:', dealDetails?.SHIP_TO || 'N/A'],
      ['Company Name:', dealDetails?.COMPANY_NAME || 'N/A'],
      ['Responsible:', dealDetails?.CONTACT_NAME || 'N/A'],
      ['Email:', dealDetails?.EMAIL || 'N/A'],
      ['Country:', dealDetails?.COUNTRY || 'N/A'],
      ['Telephone:', dealDetails?.TELEPHONE || 'N/A'],
    ];

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Customer Details', margin, yPosition);
    doc.autoTable({
      head: [customerHeaders],
      body: customerData,
      startY: yPosition + 2,
      margin: { left: margin },
      tableWidth: tableWidth,
      styles: { fontSize: 6, cellPadding: 1, fillColor: [240, 240, 240] },
      headStyles: { fillColor: [70, 130, 180], textColor: 255, fontSize: 7 }
    });
    const lastYCustomer = doc.lastAutoTable.finalY;

    // Quotation Details Table (Right)
    const quotationHeaders = ['Field', 'Value'];
    const quotationData = [
      ['Proforma Invoice', `${dealDetails?.deal?.TITLE || "Invoice"}_${timestamp}`],
      ['Currency', dealDetails?.deal?.CURRENCY_ID || 'N/A'],
      ['Delivery Terms', dealDetails?.DELIVERY_TERMS || 'N/A'],
      ['Payment Terms', dealDetails?.PAYMENT_TERMS || 'N/A'],
      ['Valid For', dealDetails?.VALID_FOR || 'N/A'],
      ['HS CODE', dealDetails?.HS_CODE || 'N/A'],
      ['Delivery Time', dealDetails?.DELIVERY_TIME || 'N/A'],
      ['Notes', dealDetails?.NOTES || 'N/A']
    ];

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Quotation Details', pageWidth / 2 + (tableGap / 2), yPosition);
    doc.autoTable({
      head: [quotationHeaders],
      body: quotationData,
      startY: yPosition + 2,
      margin: { left: pageWidth / 2 + (tableGap / 2) },
      tableWidth: tableWidth,
      styles: { fontSize: 6, cellPadding: 1, fillColor: [240, 240, 240] },
      headStyles: { fillColor: [70, 130, 180], textColor: 255, fontSize: 7 }
    });
    const lastYQuotation = doc.lastAutoTable.finalY;

    yPosition = Math.max(lastYCustomer, lastYQuotation) + 10;

    // 3. Products Information Table - Simplified columns to fit better
    const productHeaders = [
      'No.', 'Product', 'QTY', 'EXW/USD', 'AMOUNT', 'COMPANY', 'ORIGIN'
    ];

    const productData = productRows.map(row => {
      const sellingPriceUSD = safeNum(row.SELLING_PRICE_USD);
      const quantity = safeNum(row.QUANTITY);
      const amountUSD = (sellingPriceUSD * quantity).toFixed(2);
      return [
        row.NO || '',
        row.NAME || '',
        row.QUANTITY || '',
        sellingPriceUSD || '',
        amountUSD || '',
        row.COMPANY || '',
        row.ORIGIN || ''
      ];
    });

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Products Information', margin, yPosition);
    yPosition += 2;

    doc.autoTable({
      head: [productHeaders],
      body: productData,
      startY: yPosition,
      margin: { left: margin, right: margin },
      tableWidth: contentWidth,
      styles: { fontSize: 5, cellPadding: 1, overflow: 'linebreak' },
      headStyles: { fillColor: [70, 130, 180], textColor: 255, fontSize: 5 },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 30 },
        2: { cellWidth: 10 },
        3: { cellWidth: 15 },
        4: { cellWidth: 15 },
        5: { cellWidth: 25 },
        6: { cellWidth: 15 }
      }
    });

    yPosition = doc.lastAutoTable.finalY + 10;

    // Final section
    const bankDetails = [
      'Note:',
      '1- Items tagged with this tag " ****** " are limited on the market, so it is possible that not all the quantity will be available.',
      '2- The expiry date is not less than 15 months, otherwise we will take a confirmation from the customer about the  expiry date that are less',
    ];

    let textY = yPosition;
    doc.setFontSize(6);
    doc.setFont('helvetica', 'bold');
    doc.text(bankDetails[0], margin, textY);
    doc.setFont('helvetica', 'normal');

    for (let i = 1; i < bankDetails.length; i++) {
      textY += 3;
      doc.text(bankDetails[i], margin, textY);
    }

    // Return the PDF as a File object instead of saving
    const pdfBlob = doc.output('blob');
    const fileName = `Kwesi_Quotation_${dealId || new Date().toISOString().slice(0, 10)}.pdf`;

    showNotification('PDF generated successfully!', 'success');
    return new File([pdfBlob], fileName, { type: 'application/pdf' });

  } catch (error) {
    console.error("PDF export error:", error);
    showNotification(`PDF export failed: ${error.message}`, 'error');
    throw error; // Re-throw to be caught by caller
  } finally {
    hideLoadingOverlay();
  }
}

async function generateComprehensivePdf(type, currentDealId) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF('landscape');
  const timestamp = Date.now();

  // ✅ Load Images
  const logoUrl = await loadLogoImage();

  doc.setProperties({
    title: `Kwesi Invoice - ${type}`,
    subject: 'Invoice',
    author: 'Kwesi Pharma',
    creator: 'Kwesi Invoice System'
  });

  const pageWidth = doc.internal.pageSize.width;
  const margin = 15;
  let yPosition = 15;

  // Header section updated with full company details
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8);
  const leftColumnX = margin;
  let currentY = yPosition;

  // Insert Logo
  if (logoUrl) {
    doc.addImage(logoUrl, "PNG", pageWidth - 80, currentY - 10, 80, 40);
  }

  // Company Name and Address
  doc.text('KWESİ PHARMA İTHALAT İHRACAT TİC. Lİ. Şİ', leftColumnX, currentY);
  currentY += 6;
  doc.text('ORUÇREİS MAH. GİYİMKENT 1.SK B4 NO :47/A', leftColumnX, currentY);
  currentY += 6;
  doc.text('ESENLER/İSTANBUL MAH. SEVKET CICIOGLU SK.', leftColumnX, currentY);
  currentY += 8; // Extra space before contact info

  // Contact Info in two columns
  const rightColumnX = leftColumnX + 70; // Adjust spacing as needed

  doc.text('VKN : 5901154475', leftColumnX, currentY);
  doc.text('GLN : 8683541000016', rightColumnX, currentY);
  currentY += 6;

  doc.text('MOB:+905333509093', leftColumnX, currentY);
  doc.text('info@kwesipharma.com', rightColumnX, currentY);
  currentY += 6;

  doc.text('TEL:+905333509093', leftColumnX, currentY);
  doc.text('www.kwesipharma.com', rightColumnX, currentY);

  // Update the main yPosition for the next element
  yPosition = currentY + 15;


  // FETCH FULL DEAL INFO
  const dealDetails = await getDealDetailsForDocument(currentDealId);

  // Customer and Quotation Details Tables
  const contentWidth = pageWidth - (2 * margin);
  const sideTableWidth = (contentWidth / 2) - 5;
  const tableGap = 10;

  const sharedTableStyles = {
    theme: 'grid',
    headStyles: {
      fillColor: [237, 109, 28], // Orange
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    styles: {
      fontSize: 8,
      cellPadding: 3,
      lineWidth: 0.3,
      lineColor: [84, 201, 226], // Blue
    },
    columnStyles: { 0: { fontStyle: 'bold' } }
  };

  const customerData = [
    ['BILL TO:', dealDetails?.BILL_TO || 'N/A'],
    ['SHIP TO:', dealDetails?.SHIP_TO || 'N/A'],
    ['Company Name:', dealDetails?.COMPANY_NAME || 'N/A'],
    ['Responsible ID:', dealDetails?.RESPONSIBLE || 'N/A'],
    ['Email:', dealDetails?.EMAIL || 'N/A'],
    ['Country:', dealDetails?.COUNTRY || 'N/A'],
    ['Telephone:', dealDetails?.TELEPHONE || 'N/A'],
  ];
  doc.autoTable({
    head: [['Customer Details', '']],
    body: customerData,
    startY: yPosition,
    margin: { left: margin },
    tableWidth: sideTableWidth,
    ...sharedTableStyles
  });
  const finalY = doc.lastAutoTable.finalY;

  const quotationData = [
    ['Proforma Invoice', `${dealDetails?.deal?.TITLE || "Invoice"}_${timestamp}`],
    ['Currency', dealDetails?.deal?.CURRENCY_ID || 'N/A'],
    ['Delivery Terms', dealDetails?.DELIVERY_TERMS || 'N/A'],
    ['Payment Terms', dealDetails?.PAYMENT_TERMS || 'N/A'],
    ['Valid For', dealDetails?.VALID_FOR || 'N/A'],
    ['HS CODE', dealDetails?.HS_CODE || 'N/A'],
    ['Delivery Time', dealDetails?.DELIVERY_TIME || 'N/A'],
    ['Notes', dealDetails?.NOTES || 'N/A']
  ];
  doc.autoTable({
    head: [['Quotation Details', '']],
    body: quotationData,
    startY: yPosition,
    margin: { left: margin + sideTableWidth + tableGap },
    tableWidth: sideTableWidth,
    ...sharedTableStyles
  });

  yPosition = finalY + 10;

  // MAIN INVOICE TABLE (Detailed Product List)
  const productHeaders = ['No.', 'Product Description', 'QTY', 'Unit Price', 'Total Amount', 'Company', 'Origin'];
  const productData = productRows.map(row => {
    const price = parseFloat(row.SELLING_PRICE || 0);
    const quantity = parseFloat(row.QUANTITY || 0);
    const amount = price * quantity;
    return [
      row.NO || '',
      row['PRODUCT NAME'] || '',
      quantity,
      `${price.toFixed(2)}`,
      `${amount.toFixed(2)}`,
      row.COMPANY || '',
      row.ORIGIN || ''
    ];
  });

  doc.autoTable({
    head: [productHeaders],
    body: productData,
    startY: yPosition,
    margin: { left: margin, right: margin },
    ...sharedTableStyles,
    didDrawPage: (data) => {
      yPosition = data.cursor.y;
    }
  });
  // SECOND PAGE
  // SECOND PAGE
  doc.addPage();
  const newPageHeight = doc.internal.pageSize.height;

  const termsStartY = 30;
  const termsX = margin;

  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text('TERMS AND CONDITIONS:', termsX, termsStartY);

  doc.setFontSize(7);
  doc.setFont(undefined, 'normal');
  const terms = [
    '1- The mentioned delivery time above is not including shipping procedures duration. Arrival date is changeable according to the airlines availability.',
    '2- Documents that can be provided with the shipment: 1- CI / 2- PL / 3- COO / 4- Air Waybill.',
  ];
  terms.forEach((term, index) =>
    doc.text(term, termsX, termsStartY + 12 + (index * 8), { maxWidth: 200 })
  );

  return doc;
}

async function createBasicTemplate() {
  //console.log("Creating fallback template...");

  // Create a basic Word document structure using PizZip
  const zip = new PizZip();

  // Create the basic Word document structure with simple variables
  const content = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:t>KWESİ PHARMA QUOTATION - TEST</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:t>Simple Test with Basic Variables</w:t>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblStyle w:val="TableGrid"/>
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="800"/>
        <w:gridCol w:w="3000"/>
        <w:gridCol w:w="1000"/>
      </w:tblGrid>
      <w:tr>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>No.</w:t>
            </w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>Product Name</w:t>
            </w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>QTY</w:t>
            </w:r>
          </w:p>
        </w:tc>
      </w:tr>
      {{#products}}
      <w:tr>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>{{no}}</w:t>
            </w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>{{productName}}</w:t>
            </w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:p>
            <w:r>
              <w:t>{{qty}}</w:t>
            </w:r>
          </w:p>
        </w:tc>
      </w:tr>
      {{/products}}
    </w:tbl>
    <w:p>
      <w:r>
        <w:t>Total Products: {{totals.totalQuantity}}</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`;

  // Add the document content
  zip.file("word/document.xml", content);

  // Add required Office Open XML files
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);

  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);

  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`);

  // Generate the zip file as ArrayBuffer
  return zip.generate({ type: "arraybuffer" });
}

function showLoadingOverlay(message = "Processing...") {
  const overlay = document.getElementById("loadingOverlay");
  if (!overlay) return;
  const loadingText = overlay.querySelector(".loading-text");
  loadingText.textContent = message;
  overlay.classList.remove("d-none");
}

function hideLoadingOverlay() {
  const overlay = document.getElementById("loadingOverlay");
  if (!overlay) return;
  overlay.classList.add("d-none");
}

function showNotification(message, type = "info", duration = 3000) {
 // console.log(`[${type}] ${message}`);

  // Create notification element
  const notification = document.createElement("div");
  notification.className = `alert alert-${type === "error" ? "danger" : type === "success" ? "success" : "info"} alert-dismissible fade show position-fixed`;
  notification.style.cssText = "top: 20px; right: 20px; z-index: 9999; min-width: 300px;";

  notification.innerHTML = `
    <i class="fas fa-${type === "error" ? "exclamation-triangle" : type === "success" ? "check-circle" : "info-circle"} me-2"></i>
    ${message}
    <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
  `;

  // Add to page
  document.body.appendChild(notification);

  // Auto-remove after duration
  if (duration > 0) {
    setTimeout(() => {
      if (notification.parentNode) {
        notification.remove();
      }
    }, duration);
  }
}

async function loadDealProducts() {
  try {
    if (!dealId) {
      console.error("No deal ID available to load products");
      throw new Error("No deal ID available");
    }

    // Check for saved data in the deal's custom field
    const savedData = await checkForSavedData(dealId);

    if (savedData && savedData.length > 0) {
      //console.log("Loading saved data from deal custom field");
      await loadSavedData(savedData);
    } else {
      //console.log("No saved data found, fetching fresh data from deal");
      await loadFreshData();
    }

    // Recalculate all rows once loaded
    productRows.forEach((_, idx) => recalcRow(idx));

    console.log(productRows);
    renderCompleteTable();
    // verifyFieldMappings();
  } catch (error) {
    console.error("Error loading deal products:", error);
    showNotification("Error loading products data", "error");
  }
}

async function refreshEstimateIdDisplay() {
  // ✅ Requirement #5: Refresh the Estimate ID dropdown
  if (dealId) {
    await populateEstimateDropdown(dealId);
  }
}

async function checkCommercialManagerAccess() {
  //console.log("start Checking Commercial Manager Access");
  try {
    const userId = await getCurrentUserId();
    const commercialIds = PERMISSIONS.CommercialManagers;

   // console.log("UserID: " + userId);
    //console.log("Commercial IDs: " + commercialIds);

    if (commercialIds.includes(userId)) {
     // console.log("Yes in the CommercialIds")
      document.getElementById("commercialDivInputs").style.setProperty("display", "flex", "important");
    } else {
      document.getElementById("commercialDivInputs").style.display = "none";
    }
  } catch (err) {
    console.error("Error checking access:", err);
  }
}

async function createEstimate(title, stageId, dealId, contactId = null, amount = null, currency = 'USD', pdfDetailUrl = null) {
  const webhookBase = 'https://kwesi.bitrix24.com/rest/9/v9v8uoh01tpi6crt';
  const webhookUrl = `${webhookBase}/crm.quote.add.json`;

  const fields = {
    TITLE: title,
    STAGE_ID: stageId,
    UF_CRM_688A3D5328508: dealId, // Deal link field
    UF_CRM_QUOTE_1755171194: 1
  };

  if (contactId) fields.CONTACT_ID = contactId;
  if (amount) fields.OPPORTUNITY = amount;
  if (currency) fields.CURRENCY_ID = currency;

  // Attach the Bitrix detail URL in the custom file field
  if (pdfDetailUrl) {
    fields.UF_CRM_688A359C89DBE = pdfDetailUrl;
  }

  const body = { fields, params: { REGISTER_SONET_EVENT: "Y" } };

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const data = await response.json();
    if (data.error) {
      throw new Error(`Bitrix24 API error: ${data.error_description || data.error}`);
    }
    return data.result;

  } catch (err) {
    console.error('Failed to create estimate:', err);
    throw err;
  }
}

async function uploadFileToBitrix(file) {
  const folderId = 1;
  const timestamp = Date.now();
  const uniqueFileName = `${file.name.replace(/\.[^/.]+$/, "")}_${timestamp}.pdf`;

  const initRes = await fetch(`${baseApiUrl}disk.folder.uploadfile.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: folderId, data: { NAME: uniqueFileName } })
  });
  const initData = await initRes.json();
  if (!initData.result?.uploadUrl) throw new Error("Could not get Bitrix upload URL.");

  const uploadUrl = initData.result.uploadUrl;
  const formData = new FormData();
  formData.append("file", file, uniqueFileName);

  const uploadRes = await fetch(uploadUrl, { method: "POST", body: formData });
  const uploadResult = await uploadRes.json();
  if (!uploadResult.result?.DETAIL_URL) throw new Error("File upload to Bitrix failed.");

  return uploadResult.result.DETAIL_URL;
}

async function updateEstimate(
  estimateId,
  title,
  stageId,
  dealId,
  contactId = null,
  amount = null,
  currency = 'USD',
  pdfDetailUrl = null
) {
  const webhookBase = 'https://kwesi.bitrix24.com/rest/9/v9v8uoh01tpi6crt';

  // Step 1: Get current value of the counter field
  let counterValue = 1; // default if null/zero
  try {
    const getResponse = await fetch(
      `${webhookBase}/crm.quote.get.json?id=${estimateId}`
    );
    const getData = await getResponse.json();
    if (getData.result && getData.result.UF_CRM_QUOTE_1755171194) {
      let current = parseInt(getData.result.UF_CRM_QUOTE_1755171194, 10) || 0;
      counterValue = current > 0 ? current + 1 : 1;
    }
  } catch (err) {
    console.warn(
      'Could not fetch current UF_CRM_QUOTE_1755171194 value, defaulting to 1',
      err
    );
  }

  // Step 2: Prepare fields for update
  const fields = {
    ID: estimateId,
    TITLE: title,
    STAGE_ID: stageId,
    UF_CRM_688A3D5328508: dealId, // Deal link field
    UF_CRM_QUOTE_1755171194: counterValue // updated counter value
  };

  if (contactId) fields.CONTACT_ID = contactId;
  if (amount) fields.OPPORTUNITY = amount;
  if (currency) fields.CURRENCY_ID = currency;
  if (pdfDetailUrl) fields.UF_CRM_688A359C89DBE = pdfDetailUrl;

  const body = {
    id: estimateId,
    fields,
    params: { REGISTER_SONET_EVENT: 'Y' }
  };

  // Step 3: Send update request
  try {
    const updateResponse = await fetch(
      `${webhookBase}/crm.quote.update.json`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }
    );

    const data = await updateResponse.json();
    if (data.error) {
      throw new Error(
        `Bitrix24 API error: ${data.error_description || data.error}`
      );
    }
    return data.result;
  } catch (err) {
    console.error('Failed to update estimate:', err);
    throw err;
  }
}

async function handleUpdateEstimate() {
  try {
    // Prompt user for estimate ID
    const estimateId = prompt("Please enter the Estimate ID you want to update:");
    if (!estimateId || isNaN(estimateId)) {
      alert("Invalid Estimate ID. Please try again.");
      return;
    }

    await saveDataToBitrix();

    let totalProfit = 0;
    if (Array.isArray(productRows)) {
      productRows.forEach(row => {
        const profitValue = parseFloat(row.PROFIT || row.TOTAL_PROFIT || 0);
        if (!isNaN(profitValue)) totalProfit += profitValue;
      });
    }

    const details = await getDealDetailsForDocument(dealId);
    if (!details || !details.deal) {
      alert("Could not fetch deal details.");
      return;
    }

    const pdfFile = await exportAsPdf();
    //console.log("Uploading PDF to Bitrix...");
    let pdfDetailUrl = await uploadFileToBitrix(pdfFile);

    await updateEstimate(
      estimateId,
      details.deal.TITLE,
      "Quotation Ready",
      details.deal.ID,
      details.contact?.ID || null,
      totalProfit,
      details.deal.CURRENCY_ID || "USD",
      pdfDetailUrl
    );

    // ✅ Requirement #5: Update the estimate ID dropdown
    estimateId = parseInt(estimateId);
    const dropdown = document.getElementById("estimate-dropdown");
    if (dropdown) dropdown.value = estimateId;

    alert(`Estimate updated successfully! ID: ${estimateId}\nTotal Profit: ${totalProfit}`);
  } catch (err) {
    console.error("Error updating estimate:", err);
    alert("Failed to update estimate. See console for details.");
  }
}

document.addEventListener("DOMContentLoaded", checkCommercialManagerAccess);
document.addEventListener("DOMContentLoaded", async () => {
  try {
    // 1. Get current user info
    currentUserId = await getCurrentUserId();
    currentUserRole = determineUserRole();

    const userEl = document.getElementById("user-id");
    if (userEl) userEl.textContent = currentUserId;

    // 2. Get deal ID with fallback to manual input
    dealId = await getDealId();
    if (!dealId) {
      alert("No deal ID provided. Some features may not work.");
      return;
    }

    const dealEl = document.getElementById("deal-id");
    if (dealEl) dealEl.textContent = dealId || "N/A";

    // ✅ Requirement #5: Populate Estimate ID dropdown with all available estimates
    await populateEstimateDropdown(dealId);

    // 3. Attach global input handlers
    attachGlobalInputs();

    // 4. Set up button event listeners
    const saveBtn = document.getElementById("saveDataBtn");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => saveDataToBitrix(dealId));
    }

    // Create Estimate button
    const createEstimateBtn = document.getElementById("createEstimateBtn");
    if (createEstimateBtn) {
      createEstimateBtn.addEventListener("click", async function () {
        try {
          // Calculate total profit
          let totalProfit = 0;
          if (Array.isArray(productRows)) {
            productRows.forEach(row => {
              const profitValue = parseFloat(row.PROFIT || row.TOTAL_PROFIT || 0);
              if (!isNaN(profitValue)) totalProfit += profitValue;
            });
          }

          // Get deal details
          const details = await getDealDetailsForDocument(dealId);

          // Generate and upload PDF
         // console.log("Uploading PDF to Bitrix...");
          const doc = await generateComprehensivePdf('Estimate', dealId);
          const pdfBlob = doc.output("blob");
          const pdfFile = new File([pdfBlob], `kwesi-Estimate-${dealId}.pdf`, { type: "application/pdf" });
          const pdfLink = await uploadFileToBitrix(pdfFile);

          // Create the estimate
          const estimateId = await createEstimate(
            details.DEAL_TITLE,              // ✅ Deal Title
            "New Quotation Request",
            details.DEAL_ID,                 // ✅ Deal ID
            details.CONTACT_ID,              // ✅ Contact ID
            totalProfit,
            details.CURRENCY_ID || "USD",    // ✅ Currency
            pdfLink
          );

          await saveDataToBitrix(dealId);

          // ✅ Requirement #5: Update the estimate ID dropdown
          const dropdown = document.getElementById("estimate-dropdown");
          if (dropdown) dropdown.value = estimateId;

          alert(`Estimate created successfully! ID: ${estimateId}\nTotal Profit: ${totalProfit}`);
        } catch (err) {
          console.error("Error creating estimate:", err);
          alert("Failed to create estimate. See console for details.");
        }
      });
    }

    // Update Estimate button
    const updateEstimateBtn = document.getElementById("UpdateEstimateBtn");
    if (updateEstimateBtn) {
      updateEstimateBtn.addEventListener("click", async function () {
        try {
          // Prompt user for estimate ID
          const estimateId = prompt("Please enter the Estimate ID you want to update:");
          if (!estimateId || isNaN(estimateId)) {
            alert("Invalid Estimate ID. Please try again.");
            return;
          }

          // First save the current data
          await saveDataToBitrix(dealId);

          // Calculate total profit
          let totalProfit = 0;
          if (Array.isArray(productRows)) {
            productRows.forEach(row => {
              const profitValue = parseFloat(row.PROFIT || row.TOTAL_PROFIT || 0);
              if (!isNaN(profitValue)) totalProfit += profitValue;
            });
          }

          // Get deal details
          const details = await getDealDetailsForDocument(dealId);

          // Generate and upload PDF
         // console.log("Uploading PDF to Bitrix...");
          const doc = await generateComprehensivePdf('Estimate', dealId);
          const pdfBlob = doc.output("blob");
          const pdfFile = new File([pdfBlob], `kwesi-Estimate-${dealId}.pdf`, { type: "application/pdf" });
          const pdfLink = await uploadFileToBitrix(pdfFile);

          // Update the estimate
          await updateEstimate(
            estimateId,
            details.DEAL_TITLE,              // ✅ Deal Title
            "New Quotation Request",
            details.DEAL_ID,                 // ✅ Deal ID
            details.CONTACT_ID,              // ✅ Contact ID
            totalProfit,
            details.CURRENCY_ID || "USD",    // ✅ Currency
            pdfLink
          );

          alert(`Estimate updated successfully! ID: ${estimateId}\nTotal Profit: ${totalProfit}`);
        } catch (err) {
          console.error("Error updating estimate:", err);
          alert("Failed to update estimate. See console for details.");
        }
      });
    }

    // 5. Load deal products and initialize table
    await loadDealProducts();

    // 6. Check commercial manager access for special features
    await checkCommercialManagerAccess();

    // ✅ Requirement #5: Refresh estimate ID display after everything is loaded
    await refreshEstimateIdDisplay();

  } catch (e) {
    console.error("Initialization error:", e);
    showNotification("Error initializing application: " + e.message, "error");
  }
});

async function refreshEstimateDropdown() {
  if (dealId) {
    await populateEstimateDropdown(dealId);
    showNotification('Estimate list refreshed', 'success', 2000);
  }
}

// Add click event listener for the refresh button to also refresh estimates
document.addEventListener("DOMContentLoaded", () => {
  const refreshBtn = document.querySelector('.refresh-btn-small');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      // Refresh the page data
      location.reload();
      // Also refresh estimates dropdown
      await refreshEstimateDropdown();
    });
  }
});

// Add new function to refresh product data when estimate changes
async function refreshProductDataForEstimate(newEstimateId) {
  try {
   // console.log(`🔄 Refreshing product data for Estimate ID: ${newEstimateId}`);

    // Clear existing product data
    productRows = [];

    // Fetch new product data for the selected estimate
    const newProductRows = await getProductRows(dealId, newEstimateId);
    if (newProductRows && newProductRows.length > 0) {
      productRows = newProductRows;
     // console.log(`✅ Loaded ${productRows.length} product rows for Estimate ${newEstimateId}`);

      // Re-render the table with new data
      renderProductTable();
    } else {
     // console.log(`ℹ️ No product data found for Estimate ${newEstimateId}`);
      // Clear the table
      const tableBody = document.querySelector('#product-table tbody');
      if (tableBody) {
        tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No products found for this estimate</td></tr>';
      }
    }
  } catch (error) {
    console.error('❌ Error refreshing product data:', error);
    showNotification('Error refreshing product data', 'error', 3000);
  }
}
