# MANUAL DE INSTALACIÓN Y DESPLIEGUE TÉCNICO — FUTBOLZONE

---

**PROYECTO FINAL FORMATIVO:** Plataforma Web Integral para la Gestión, Agendamiento, Control y Fidelización de Canchas Sintéticas Deportivas  
**SISTEMA:** FutbolZone Full-Stack  
**PROGRAMA DE FORMACIÓN:** Análisis y Desarrollo de Software (ADSO)  
**INSTITUCIÓN:** Servicio Nacional de Aprendizaje — SENA  
**FECHA DE ELABORACIÓN:** Noviembre de 2026  
**VERSIÓN:** 2.0.0 Oficial de Producción  

---

## 1. INTRODUCCIÓN

**FutbolZone** es un ecosistema tecnológico web full-stack diseñado para modernizar y automatizar de extremo a extremo la reserva, liquidación, control de horarios y fidelización de complejos deportivos de canchas sintéticas (Fútbol 5, Fútbol 7 y Fútbol 11).

### Problema que soluciona:
Tradicionalmente, la administración de complejos deportivos sufre de pérdidas de reservas, horarios duplicados, falta de trazabilidad en métodos de pago digitales (Nequi, Daviplata, Tarjetas), ausencia de historial de clientes y dependencia de libretas físicas o chats desorganizados. 

FutbolZone resuelve estas problemáticas brindando:
1. **Control de concurrencia y validación de horarios:** Impide que dos clientes reserven la misma cancha en franjas incompatibles.
2. **Directorio automático de clientes:** Cada usuario que se registra queda sincronizado en la base de datos y visible para la administración con su historial de reservas, teléfono y estado.
3. **Persistencia garantizada:** Arquitectura dual compatible con SQLite para desarrollo local y PostgreSQL administrado en la nube para despliegues públicos en Vercel, evitando la pérdida de registros.
4. **Fidelización y cupones:** Sistema de 5 firmas en canchas elegibles (Central y Norte), acumulación de puntos por reservas completadas y validación estricta de cupones de descuento.
5. **Simulación de pasarelas de pago:** Pantallas interactivas y seguras para Nequi, Daviplata, Tarjetas y Pago en Recepción.

---

## 2. REQUISITOS PREVIOS DEL SISTEMA

### Sistemas Operativos Compatibles
- Windows 10 / 11 (64 bits).
- Distribuciones Linux (Ubuntu 20.04+, Debian 11+, Fedora).
- macOS Monterey 12.0 en adelante.

### Herramientas y Lenguajes Requeridos
| Herramienta / Software | Versión Recomendada | Propósito en el Proyecto |
|---|---|---|
| **Node.js** | v20.x o v24.x LTS | Entorno de ejecución para Frontend (Vite + React) y herramientas de migración |
| **npm** | v10.x o superior | Gestor de paquetes y dependencias JavaScript / TypeScript |
| **Python** | v3.11.x o v3.12.x | Intérprete para la API del Backend (FastAPI + Uvicorn) |
| **Git** | v2.40+ | Control de versiones y despliegue continuo con GitHub |
| **Navegador Web** | Chrome, Edge, Firefox, Safari | Renderizado de interfaz de usuario y pruebas de usuario |

---

## 3. INSTALACIÓN DEL ENTORNO DE DESARROLLO

### 3.1. Instalación de Node.js
1. Descargue el instalador LTS desde el sitio oficial: `https://nodejs.org/`.
2. Ejecute el instalador marcando la casilla de verificación para incluir `npm`.
3. Verifique en su terminal o consola:
   ```bash
   node -v
   npm -v
   ```

### 3.2. Instalación de Python
1. Descargue el instalador desde `https://www.python.org/downloads/`.
2. **IMPORTANTE:** Durante la instalación en Windows, marque la casilla **"Add python.exe to PATH"**.
3. Verifique la versión instalada:
   ```bash
   python --version
   ```

---

## 4. DESCARGA Y ESTRUCTURA DEL PROYECTO

### 4.1. Clonación del Repositorio
Abra una terminal en la carpeta donde desea alojar el proyecto y ejecute:
```bash
git clone https://github.com/sebastiansarmiento1230-ai/ProyectoFinalFutbolZone.git FutbolZone-ADSO
cd FutbolZone-ADSO
```

### 4.2. Estructura de Directorios Principal
```text
FutbolZone-ADSO/
│
├── backend/                  # Servidor de API RESTful en FastAPI
│   ├── app/
│   │   ├── config/           # Configuración de base de datos dual (SQLite / PostgreSQL)
│   │   ├── controllers/      # Lógica de negocio (usuarios, reservas, canchas, pagos)
│   │   ├── models/           # Modelos relacionales ORM (SQLAlchemy)
│   │   ├── routes/           # Endpoints HTTP (REST)
│   │   ├── schemas/          # Validaciones de entrada y salida (Pydantic)
│   │   └── utils/            # Utilidades de seguridad, hashing, tokens JWT y email
│   ├── futbolzone.db         # Base de datos SQLite local (desarrollo)
│   ├── main.py               # Punto de entrada del servidor FastAPI (puerto 5000)
│   └── requirements.txt      # Librerías de Python
│
├── frontend/                 # Aplicación de Usuario en React + Vite + TypeScript
│   ├── src/
│   │   ├── components/       # Vistas y componentes (Admin, Cliente, Reservas, Mapas)
│   │   ├── services/         # Cliente HTTP API y persistencia
│   │   └── data/             # Catálogos de productos por cancha
│   ├── package.json          # Dependencias y scripts de compilación Vite
│   └── vite.config.ts        # Configuración de empaquetado y proxy local
│
├── docs/                     # Documentación técnica académica SENA
│   ├── Manual_Instalacion_FutbolZone.md
│   └── Backlog_FutbolZone_Navegable.xlsx
│
├── iniciar_proyecto.bat      # Script automatizado de encendido local para Windows
├── detener_proyecto.bat      # Script para liberar puertos y apagar servicios
└── vercel.json               # Configuración multi-servicio para despliegue en Vercel
```

---

## 5. CONFIGURACIÓN DE VARIABLES DE ENTORNO

El sistema requiere variables de configuración para el entorno de ejecución. Cree un archivo `.env` dentro de la carpeta `backend/` tomando como referencia el archivo `backend/.env.example`:

### Ejemplo de variables de entorno (`backend/.env`):
```ini
# ================================================
# CONFIGURACIÓN FUTBOLZONE - ENTORNO LOCAL Y NUBE
# ================================================

# Entorno de base de datos (Si está vacía, el sistema usa SQLite futbolzone.db)
# Para producción en la nube (Neon / Supabase), configure su URL PostgreSQL:
# DATABASE_URL=postgresql://usuario:contraseña@servidor.neon.tech/futbolzone?sslmode=require

# Llave criptográfica para firmas de tokens JWT
SECRET_KEY=futbolzone_adso_sena_segura_2026
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440

# URL de origen para CORS
FRONTEND_URL=http://localhost:5173

# Servicio de Correo SMTP para Códigos de Verificación y Recuperación
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=tu_correo_gmail@gmail.com
SMTP_PASSWORD=tu_contraseña_de_aplicacion_gmail
SMTP_FROM=tu_correo_gmail@gmail.com
SMTP_FROM_NAME=FutbolZone Oficial
SMTP_TLS=true
SMTP_SSL=false
```

---

## 6. INSTALACIÓN DE DEPENDENCIAS

### 6.1. Backend (Python)
Abra una consola en la raíz del proyecto y ejecute:
```bash
cd backend
python -m pip install --upgrade pip
pip install -r requirements.txt
cd ..
```

### 6.2. Frontend (Node.js & Vite)
Abra otra consola o navegue a la carpeta frontend:
```bash
cd frontend
npm install
cd ..
```

---

## 7. EJECUCIÓN Y PRUEBA EN ENTORNO LOCAL

### Método 1: Lanzador Automatizado (Recomendado para Windows)
Haga doble clic sobre el archivo ejecutable:
```text
iniciar_proyecto.bat
```
Este archivo batch:
1. Inicia el servidor backend en `http://localhost:5000` con recarga automática.
2. Inicia el servidor de desarrollo frontend en `http://localhost:5173`.
3. Abre automáticamente su navegador web predeterminado en la dirección de la plataforma.

### Método 2: Lanzamiento Manual por Terminales
- **Terminal 1 (Backend):**
  ```bash
  cd backend
  python main.py
  ```
- **Terminal 2 (Frontend):**
  ```bash
  cd frontend
  npm run dev
  ```

---

## 8. ACCESO Y CUENTAS PREDETERMINADAS DE DEMOSTRACIÓN

Para la sustentación ante el instructor o pruebas locales:

### 👤 Cuenta de Administrador:
- **Correo:** `admin@futbolzone.com`
- **Contraseña:** `admin123`
- **Capacidades:** Métricas de ingresos y ocupación, Directorio de Clientes, Control y Liquidación de Reservas con búsqueda, Aprobación/Rechazo de turnos, Gestión de canchas y empleados.

### ⚽ Cuenta de Cliente Demo:
- **Correo:** `cliente@futbolzone.com`
- **Contraseña:** `cliente123`
- **Capacidades:** Agendamiento de canchas con kits y árbitro, pasarelas de pago simuladas, historial de reservas, tarjeta de 5 firmas de fidelización, cupones y puntos.

---

## 9. CONFIGURACIÓN DEL DESPLIEGUE EN VERCEL Y GITHUB

### 9.1. ¿Cómo actualizar el código en GitHub?
Cada vez que realice mejoras:
```bash
git add .
git commit -m "Mejoras de persistencia, fidelizacion y documentacion ADSO"
git push origin main
```

### 9.2. Configuración de Base de Datos Persistente en Producción
Para que los clientes registrados desde internet permanezcan guardados de por vida sin ser borrados por Vercel:
1. Cree una base de datos gratuita de **PostgreSQL** en [Neon.tech](https://neon.tech) o [Supabase.com](https://supabase.com).
2. Obtenga la cadena de conexión URI (ejemplo: `postgresql://user:pass@ep-cool.us-east-1.aws.neon.tech/futbolzone?sslmode=require`).
3. Vaya a su proyecto en el panel de **Vercel** (`Settings -> Environment Variables`).
4. Agregue una variable llamada `DATABASE_URL` con el valor de la cadena PostgreSQL.
5. Vercel redesplegará el proyecto y desde ese momento, todos los registros de usuarios, cupones y reservas se guardarán de forma permanente e independiente del código subido a GitHub.

---

## 10. SOLUCIÓN DE PROBLEMAS FRECUENTES

1. **Error: "El puerto 5000 ya está en uso":**
   Ejecute el archivo `detener_proyecto.bat` en la raíz del proyecto para liberar los puertos ocupados por procesos anteriores de Python o Vite.
2. **Error al enviar el código al correo electrónico:**
   El sistema está diseñado de forma tolerante a fallos: si la conexión SMTP de Google falla o no tiene internet, el backend registra el proceso y permite continuar la verificación en entornos de prueba.
3. **El navegador muestra pantalla en blanco o error de CORS:**
   Verifique que el backend esté encendido en el puerto 5000 antes de interactuar con el frontend.

---
**FUTBOLZONE — SENA ADSO 2026**  
*Documento elaborado conforme a los estándares formativos de calidad de software del Centro de Formación.*
