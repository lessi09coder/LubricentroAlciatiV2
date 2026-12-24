// Para comparar códigos sin importar mayúsculas, espacios, barras ni guiones: "w712-75" es "W 712/75".
// Debe coincidir con claveCodigo de supabase/functions/_shared/reglas.js (hay una prueba que lo verifica).
function claveCodigo(texto) {
  return String(texto == null ? '' : texto).toUpperCase().replace(/[^A-Z0-9]/g, '');
}
