import requests
import socket
from urllib.parse import urlparse

URL = "http://ssdsec.mop.gov.cl/frameset_sec.asp"

print("=== PRUEBA DE CONECTIVIDAD SSD ===")

host = urlparse(URL).hostname

# Prueba 1: resolución DNS
try:
    ip = socket.gethostbyname(host)
    print(f"DNS: OK - {ip}")
except Exception as e:
    print(f"DNS: ERROR - {type(e).__name__}: {e}")
    raise SystemExit(1)

# Prueba 2: conexión HTTP
try:
    respuesta = requests.get(
        URL,
        timeout=15,
        allow_redirects=False
    )

    print(f"HTTP: {respuesta.status_code}")
    print(f"Tipo de contenido: {respuesta.headers.get('Content-Type', 'No informado')}")

    if respuesta.status_code == 200:
        print("RESULTADO: Servidor accesible desde GitHub.")
        print("Autenticación y acceso a consultas: NO VERIFICADOS.")
    else:
        print("RESULTADO: El servidor respondió, pero requiere revisión.")

except requests.exceptions.RequestException as e:
    print(f"HTTP: ERROR - {type(e).__name__}: {e}")
    print("RESULTADO: No se pudo completar la conexión.")
    raise SystemExit(1)
