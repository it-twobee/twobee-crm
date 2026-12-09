/* La finestrella: da che giorno a che giorno. I giorni sono quelli di Roma,
   come nell'OS. Di default il mese in corso fino a oggi. Il CSV si carica sul
   mese aperto nella pagina dell'OS (§572), che ignora i post degli altri mesi:
   per il mese finito, che si carica fino al 15, si scelgono le sue date. */

var dal = document.getElementById('dal')
var al = document.getElementById('al')
var nota = document.getElementById('nota')
var oggi = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' })
var primo = oggi.slice(0, 8) + '01'
// fino al 15 l'OS accetta ancora il mese prima (GIORNI_PROROGA in lib/linkedin.ts)
var anno = Number(oggi.slice(0, 4)), mese = Number(oggi.slice(5, 7))
var scorso = mese === 1 ? (anno - 1) + '-12-01' : anno + '-' + String(mese - 1).padStart(2, '0') + '-01'
var proroga = Number(oggi.slice(8, 10)) <= 15
var primoAperto = proroga ? scorso : primo

dal.value = primo
al.value = oggi
dal.max = oggi
al.max = oggi

function controlla() {
  nota.className = 'nota'
  if (dal.value && al.value && dal.value > al.value) {
    nota.className = 'nota errore'
    nota.textContent = '«Dal» viene dopo «Al».'
    return false
  }
  nota.textContent = dal.value && dal.value < primoAperto
    ? (proroga
      ? 'Fino al 15 la sfida conta i post di questo mese e del mese scorso: quelli più vecchi l\'OS li ignora.'
      : 'La sfida conta solo i post di questo mese: quelli prima del 1° l\'OS li ignora.')
    : dal.value && al.value && dal.value.slice(0, 7) !== al.value.slice(0, 7)
      ? 'Le date prendono due mesi: nell\'OS ogni mese si carica dalla sua pagina.'
      : ''
  return true
}

function avvia(tipo) {
  if (!dal.value || !al.value || !controlla()) return
  chrome.runtime.sendMessage({ tipo: tipo, dal: dal.value, al: al.value }, function () { window.close() })
}

dal.addEventListener('change', controlla)
al.addEventListener('change', controlla)
document.getElementById('modulo').addEventListener('submit', function (e) { e.preventDefault(); avvia('raccogli') })
document.getElementById('diag').addEventListener('click', function () { avvia('diagnostica') })
