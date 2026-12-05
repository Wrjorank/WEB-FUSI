/**
 * Query string saat halaman pertama dibuka. Dibaca waktu modul dievaluasi,
 * sebelum router hash sempat menormalkan URL dan membuang `?persona=…`.
 */
export const initialQuery = new URLSearchParams(location.search);
