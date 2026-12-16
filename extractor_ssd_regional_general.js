(async function () {
    "use strict";

    // ==================================================
    // 1. CONFIGURACION
    // ==================================================

    const CONFIG = {
        anio: 2026,
        tipoDocumento: "69",
        tipoOrigen: "documentos_op.dop_tipo_origen='D'",
        filasPorPagina: 25,
        esperaMs: 2000,
        timeoutMs: 30000,
        maxPaginas: 200
    };

    const REGIONES = {
        "1": "TARAPACA",
        "2": "ANTOFAGASTA",
        "3": "ATACAMA",
        "4": "COQUIMBO",
        "5": "VALPARAISO",
        "6": "OHIGGINS",
        "7": "MAULE",
        "8": "BIOBIO",
        "9": "ARAUCANIA",
        "10": "LOS_LAGOS",
        "11": "AYSEN",
        "12": "MAGALLANES",
        "15": "METROPOLITANA",
        "16": "LOS_RIOS",
        "17": "ARICA_PARINACOTA",
        "18": "NUBLE"
    };

    const encabezados = [
        "N°",
        "Dig.",
        "N° Proc.",
        "F.Ingreso",
        "N° OP",
        "Tipo Doc.",
        "N° Doc",
        "N° Int",
        "F.Doc",
        "F.Despacho",
        "Originado",
        "Asunto",
        "Acción",
        "Referencia 1)",
        "Referencia 2)",
        "Destino",
        "Funcionario",
        "Pagina SSD",
        "Region",
        "Clasificacion DARH",
        "Evidencia DARH",
        "Codigos detectados"
    ];

    // ==================================================
    // 2. IDENTIFICAR FORMULARIO
    // ==================================================

    const formulario = Array.from(document.forms).find(
        f => f.name === "Frmingreso"
    );

    if (!formulario) {
        console.error(
            "No se encontro Frmingreso. Selecciona frmMain."
        );
        return;
    }

    const datosBase = new FormData(formulario);

    const url = new URL(
        "formulario_consultapartes.asp",
        window.location.href
    );

    // ==================================================
    // 3. VALIDAR FILTROS
    // ==================================================

    const filtros = {
        anio: datosBase.get("cboano"),
        tipoDocumento: datosBase.get("CboTipo_Dcto"),
        tipoOrigen: datosBase.get("RdbTipoOrigen"),
        region: String(
            datosBase.get("CboRegion") || ""
        ).trim(),
        origenCodigo: String(
            datosBase.get("HTxtOrigen_Cod") || ""
        ).trim(),
        origenDescripcion: String(
            datosBase.get("TxtOrigen_Des") || ""
        ).trim()
    };

    console.log("Filtros detectados:", filtros);

    const region = REGIONES[filtros.region];

    if (!region) {
        console.error(
            "Region no reconocida:",
            filtros.region
        );
        return;
    }

    if (
        filtros.anio !== String(CONFIG.anio) ||
        filtros.tipoDocumento !== CONFIG.tipoDocumento ||
        filtros.tipoOrigen !== CONFIG.tipoOrigen
    ) {
        console.error(
            "Filtros incorrectos. Selecciona N° Departamental, " +
            "INFORME TECNICO y 2026."
        );
        return;
    }

    // No restringir el origen.
    // El SSD puede conservar un codigo interno al limpiar
    // solamente el texto visible.
    if (filtros.origenDescripcion !== "") {
        console.error(
            "El campo Origen debe estar vacio."
        );
        return;
    }

    // ==================================================
    // 4. FUNCIONES AUXILIARES
    // ==================================================

    function limpiar(texto) {
        return String(texto ?? "")
            .replace(/\s+/g, " ")
            .trim();
    }

    function normalizar(texto) {
        return limpiar(texto)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toUpperCase();
    }

    function esperar(ms) {
        return new Promise(resolve =>
            setTimeout(resolve, ms)
        );
    }

    function fechaValida2026(fecha) {
        const partes = String(fecha).match(
            /^(\d{2})\/(\d{2})\/(\d{4})$/
        );

        if (!partes) return false;

        const dia = Number(partes[1]);
        const mes = Number(partes[2]);
        const anio = Number(partes[3]);

        const fechaReal = new Date(
            Date.UTC(anio, mes - 1, dia)
        );

        return (
            anio === CONFIG.anio &&
            fechaReal.getUTCFullYear() === anio &&
            fechaReal.getUTCMonth() === mes - 1 &&
            fechaReal.getUTCDate() === dia
        );
    }

    // ==================================================
    // 5. CLASIFICACION PRELIMINAR DARH
    // ==================================================

    function clasificarDARH(fila) {

        const origen = normalizar(fila[10]);
        const asunto = normalizar(fila[11]);
        const destino = normalizar(fila[15]);

        const evidencias = [];

        // Referencias institucionales.
        const patronDARH =
            /\bDARH\b|ADMINISTRACION DE RECURSOS HIDRICOS|ADMINISTRACION RECURSOS HIDRICOS/;

        const patronUnidad =
            /\bUNIDAD DE RECURSOS HIDRICOS\b/;

        // Codigos de expedientes.
        const patronCodigos =
            /\b(ND|NR|UA|VPC|VT|VP|VC)-\d{4}-\d+\b/g;

        const codigos = [
            ...new Set(
                (asunto.match(patronCodigos) || [])
            )
        ];

        const origenDARH =
            patronDARH.test(origen) ||
            patronUnidad.test(origen);

        const asuntoDARH =
            patronDARH.test(asunto) ||
            patronUnidad.test(asunto);

        const destinoDARH =
            patronDARH.test(destino) ||
            patronUnidad.test(destino);

        if (origenDARH) {
            evidencias.push("Unidad de origen DARH");
        }

        if (asuntoDARH) {
            evidencias.push("Referencia DARH en asunto");
        }

        if (destinoDARH) {
            evidencias.push("Referencia DARH en destino");
        }

        if (codigos.length > 0) {
            evidencias.push(
                "Codigos de expedientes en asunto"
            );
        }

        let clasificacion = "REVISION MANUAL";

        if (origenDARH) {
            clasificacion = "DARH IDENTIFICADO";
        } else if (
            asuntoDARH ||
            destinoDARH ||
            codigos.length > 0
        ) {
            clasificacion = "POSIBLE DARH";
        }

        return {
            clasificacion,
            evidencia: evidencias.join(" | "),
            codigos: codigos.join(" | ")
        };
    }

    // ==================================================
    // 6. ANALIZAR HTML
    // ==================================================

    function analizarRespuesta(html) {

        const doc = new DOMParser().parseFromString(
            html,
            "text/html"
        );

        const texto = limpiar(doc.body.textContent);

        // Compatible con Pagina, Página y P�gina.
        const paginasMatch = texto.match(
            /P.gina\s+(\d+)\s+de\s+(\d+)/i
        );

        const totalMatch = texto.match(
            /Total\s+Registros\s*:\s*(\d+)/i
        );

        if (!paginasMatch || !totalMatch) {
            throw new Error(
                "No se encontraron indicadores de paginacion."
            );
        }

        const paginaActual = Number(paginasMatch[1]);
        const totalPaginas = Number(paginasMatch[2]);
        const totalRegistros = Number(totalMatch[1]);

        const tablas = [
            ...doc.querySelectorAll("table")
        ];

        const tabla = tablas.find(t => {
            const contenido = limpiar(t.textContent);

            return (
                contenido.includes("Originado") &&
                contenido.includes("Asunto")
