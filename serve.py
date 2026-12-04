#!/usr/bin/env python3
"""Serveur statique local pour Studio Montage (loopback uniquement)."""
import http.server
import socketserver

PORT = 8000

with socketserver.TCPServer(("127.0.0.1", PORT), http.server.SimpleHTTPRequestHandler) as httpd:
    print(f"Studio Montage disponible sur http://127.0.0.1:{PORT}")
    httpd.serve_forever()
