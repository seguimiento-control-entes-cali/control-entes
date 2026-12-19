"""Revisa la estructura de un .xlsx (lo que suele hacer que Excel pida «reparar»), solo con la biblioteca estándar.

Uso: python3 -I tests/e2e/app-real/revisar_xlsx.py archivo.xlsx   (sale con 0 si está bien; 1 y la lista si no)
Comprueba: el zip está íntegro; [Content_Types].xml existe; toda parte XML o .rels está bien formada; cada parte que
declara [Content_Types].xml (Override) existe; cada relación interna (.rels) apunta a una parte que existe; el libro
trae al menos una hoja. No reemplaza abrirlo en Microsoft Excel (eso lo hace una persona: docs/backend/PRUEBAS_APP_REAL.md).
"""
import posixpath
import sys
import zipfile
import xml.etree.ElementTree as ET

NS_CT = '{http://schemas.openxmlformats.org/package/2006/content-types}'
NS_REL = '{http://schemas.openxmlformats.org/package/2006/relationships}'


def revisar(ruta):
    problemas = []
    try:
        z = zipfile.ZipFile(ruta)
    except zipfile.BadZipFile as e:
        return ['no es un zip válido: %s' % e]
    malo = z.testzip()
    if malo:
        problemas.append('parte dañada en el zip: %s' % malo)
    nombres = set(z.namelist())
    if '[Content_Types].xml' not in nombres:
        problemas.append('falta [Content_Types].xml')
    arboles = {}
    for n in sorted(nombres):
        if n.endswith('.xml') or n.endswith('.rels') or n.endswith('.vml'):
            try:
                arboles[n] = ET.fromstring(z.read(n))
            except ET.ParseError as e:
                problemas.append('XML mal formado en %s: %s' % (n, e))
    ct = arboles.get('[Content_Types].xml')
    if ct is not None:
        for o in ct.iter(NS_CT + 'Override'):
            parte = o.get('PartName', '').lstrip('/')
            if parte not in nombres:
                problemas.append('[Content_Types].xml declara %s y no existe' % parte)
    for n, arbol in arboles.items():
        if not n.endswith('.rels'):
            continue
        base = posixpath.dirname(posixpath.dirname(n))  # xl/_rels/workbook.xml.rels -> xl
        for r in arbol.iter(NS_REL + 'Relationship'):
            if r.get('TargetMode') == 'External':
                continue
            destino = r.get('Target', '')
            ruta_d = destino.lstrip('/') if destino.startswith('/') else posixpath.normpath(posixpath.join(base, destino))
            if ruta_d not in nombres:
                problemas.append('%s apunta a %s, que no existe' % (n, ruta_d))
    if not any(n.startswith('xl/worksheets/') and n.endswith('.xml') for n in nombres):
        problemas.append('el libro no trae hojas')
    return problemas


if __name__ == '__main__':
    p = revisar(sys.argv[1])
    for x in p:
        print('- ' + x)
    print('Estructura OK' if not p else '%d problema(s)' % len(p))
    sys.exit(1 if p else 0)
