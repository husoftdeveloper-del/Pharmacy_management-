'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let sessionToken = null;
const devResume = process.argv.includes('--pharmacy-dev')
  ? ipcRenderer.invoke('pharmacy:dev-resume').then(result => { if (result && result.ok && result.data && result.data.token) sessionToken = result.data.token; }).catch(() => {})
  : Promise.resolve();
const allowed = new Set(['bootstrap','licence','renewLicence','setup','login','logout','session','resetLookup','resetPassword','recoveryStatus','saveRecovery','bookCounts','emptyBooks','exportDatabase','preference','preferences','dashboard','inventoryValue','customerBook','customerAccounts','customerStatement','medicineBook','inventoryBook','saveMedicine','medicineBatches','updateBatch','priceList','updatePrice','labelBook','printLabels','purchaseBook','supplierBook','supplierAccounts','expenseBook','ledgerBook','reportOverview','reportBook','employeeBook','salaryBook','advanceBook','options','list','save','catalog','sale','purchase','documents','document','return','payment','expense','advance','salary','register','inventory','stockCount','savePrescription','prescriptionFile','cancelPrescription','saveUser','settings','profile','changePassword','notify','notificationSupport','saveCsv','report','generateBarcode','barcode','pdf','receipt','printBarcode','backup','restore','backupStatus','backupNow','backupChooseFolder','backupOpenFolder']);
contextBridge.exposeInMainWorld('pharmacy', Object.freeze({
  invoke: async (channel, payload = {}) => {
    await devResume;
    if (!allowed.has(channel)) throw new Error('This operation is not available.');
    const result = await ipcRenderer.invoke('pharmacy:request', { channel, payload, token: sessionToken });
    if (!result || typeof result !== 'object') throw new Error('Invalid application response.');
    if (channel === 'login' || channel === 'setup') {
      if (result.ok) sessionToken = result.data.token;
      else sessionToken = null;
    }
    if (channel === 'logout' || result.code === 'SESSION_EXPIRED' || result.code === 'LICENSE_EXPIRED') sessionToken = null;
    if (!result.ok) { const error = new Error(result.error || 'Operation failed.'); error.code = result.code; throw error; }
    if (Array.isArray(result.data)) return result.data;
    const { token, ...data } = result.data || {};
    return data;
  }
}));
