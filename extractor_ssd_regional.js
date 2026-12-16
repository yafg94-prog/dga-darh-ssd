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
        maxPaginas: 150
    };

    // Regiones DARH verificadas
    const REGIONES = {
        "5": {
            nombre: "VALPARAISO",
            codigoOrigen: "15605",
            descripcion: "DARH V REGION"
        }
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
        "Region"
    ];

    // ==================================================
    // 2. IDENTIFICAR FORMULARIO
    // ==================================================

    const formulario = Array.from(document.forms).find(
        f => f.name === "Frmingreso"
    );

    if (!formulario) {
        console.error(
            "ERROR: No se encontro el formulario Frmingreso. " +
            "Selecciona frmMain en Console."
        );
        return;
    }

    const datosBase = new FormData(formulario);

    const url = new URL(
        "formulario_consultapartes.asp",
        window.location.href
    );

    // ==================================================
    // 3. VALIDAR FILTROS REGIONALES
    // ==================================================

    const filtros = {
        anio: datosBase.get("cboano"),
        tipoDocumento: datosBase.get("CboTipo_Dcto"),
        region: datosBase.get("CboRegion"),
        origen: datosBase.get("HTxtOrigen_Cod"),
        origenDescripcion: datosBase.get("TxtOrigen_Des"),
        tipoOrigen: datosBase.get("RdbTipoOrigen")
    };

    console.log("Filtros detectados:", filtros);

    const region = REGIONES[String(filtros.region).trim()];

    if (!region) {
        console.error(
            "ERROR: Region no configurada. " +
            "Por ahora solamente esta habilitada Valparaiso."
        );
        return;
    }

    const filtrosValidos =
        filtros.anio === String(CONFIG.anio) &&
        filtros.tipoDocumento === CONFIG.tipoDocumento &&
        filtros.origen === region.codigoOrigen &&
        filtros.tipoOrigen === CONFIG.tipoOrigen;

    if (!filtrosValidos) {
        console.error(
            "ERROR: Los filtros actuales no corresponden " +
            "a la consulta DARH regional configurada."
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

    function esperar(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function normalizar(texto) {
        return limpiar(texto)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toUpperCase();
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

    function esDarhRegional(origen, region) {
        const texto = normalizar(origen);

        return (
            texto.includes("DARH") &&
            texto.includes(region.descripcion)
        );
    }

    function prepararCelda(valor) {
        let texto = String(valor ?? "");

        if (/^[=+\-@\t\r]/.test(texto)) {
            texto = "'" + texto;
        }

        return '"' +
            texto.replace(/"/g, '""') +
            '"';
    }

    // ==================================================
    // 5. ANALIZAR RESPUESTA HTML
    // ==================================================

    function analizarRespuesta(html) {
        const doc = new DOMParser().parseFromString(
            html,
            "text/html"
        );

        const texto = limpiar(doc.body.textContent);

        const paginasMatch = texto.match(
            /P.gina\s+(\d+)\s+de\s+(\d+)/i
        );

        const totalMatch = texto.match(
            /Total\s+Registros\s*:\s*(\d+)/i
        );

        if (!paginasMatch || !totalMatch) {
            throw new Error(
                "No se encontraron los indicadores " +
                "de paginacion del SSD."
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
                contenido.includes("Asunto") &&
                contenido.includes("F.Doc")
            );
        });

        if (!tabla) {
            throw new Error(
                "No se encontro la tabla de resultados."
            );
        }

        const filas = [
            ...tabla.querySelectorAll("tr")
        ]
        .map(tr =>
            [...tr.querySelectorAll("td")]
                .map(td => limpiar(td.textContent))
        )
        .filter(fila =>
            fila.length === 17 &&
            /^\d+$/.test(fila[0])
        );

        return {
            paginaActual,
            totalPaginas,
            totalRegistros,
            filas
        };
    }

    // ==================================================
    // 6. CONSULTAR UNA PAGINA
    // ==================================================

    async function consultarPagina(numeroPagina) {
        const datos = new URLSearchParams();

        for (const [clave, valor] of datosBase.entries()) {
            datos.append(clave, valor);
        }

        datos.set("whichpage", String(numeroPagina));
        datos.set("sqlQuery", "");
        datos.set("HTxtSeguro", "1");

        const controlador = new AbortController();

        const temporizador = setTimeout(() => {
            controlador.abort();
        }, CONFIG.timeoutMs);

        try {
            const respuesta = await fetch(url, {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type":
                        "application/x-www-form-urlencoded"
                },
                body: datos.toString(),
                signal: controlador.signal
            });

            if (!respuesta.ok) {
                throw new Error(
                    "HTTP " + respuesta.status +
                    " en pagina " + numeroPagina
                );
            }

            const html = await respuesta.text();

            return analizarRespuesta(html);

        } finally {
            clearTimeout(temporizador);
        }
    }

    // ==================================================
    // 7. GENERAR CSV
    // ==================================================

    function descargarCSV(registros, nombreArchivo) {
        const contenido = [
            encabezados,
            ...registros
        ];

        const csv = contenido
            .map(fila =>
                fila.map(prepararCelda).join(";")
            )
            .join("\r\n");

        const archivo = new Blob(
            ["\uFEFF" + csv],
            {
                type: "text/csv;charset=utf-8;"
            }
        );

        const direccionArchivo =
            URL.createObjectURL(archivo);

        const enlace = document.createElement("a");

        enlace.href = direccionArchivo;
        enlace.download = nombreArchivo;

        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();

        setTimeout(() => {
            URL.revokeObjectURL(direccionArchivo);
        }, 60000);

        console.log(
            "Archivo generado:",
            nombreArchivo,
            "| Registros:",
            registros.length
        );
    }

    // ==================================================
    // 8. EJECUCION PRINCIPAL
    // ==================================================

    try {
        console.log(
            "===================================="
        );

        console.log(
            "INICIANDO EXTRACCION SSD DARH REGIONAL"
        );

        console.log(
            "REGION:",
            region.nombre
        );

        console.log(
            "===================================="
        );

        const primera = await consultarPagina(1);

        const totalPaginas = primera.totalPaginas;
        const totalRegistros = primera.totalRegistros;

        if (
            primera.paginaActual !== 1 ||
            !Number.isInteger(totalPaginas) ||
            !Number.isInteger(totalRegistros) ||
            totalPaginas < 1 ||
            totalPaginas > CONFIG.maxPaginas ||
            totalRegistros < 1 ||
            totalPaginas !== Math.ceil(
                totalRegistros / CONFIG.filasPorPagina
            )
        ) {
            throw new Error(
                "Paginacion inicial inconsistente."
            );
        }

        console.log(
            "Total registros SSD:",
            totalRegistros
        );

        console.log(
            "Total paginas:",
            totalPaginas
        );

        const resultados = [];

        // ==============================================
        // RECORRER TODAS LAS PAGINAS
        // ==============================================

        for (
            let pagina = 1;
            pagina <= totalPaginas;
            pagina++
        ) {
            const datosPagina = pagina === 1
                ? primera
                : await consultarPagina(pagina);

            if (
                datosPagina.paginaActual !== pagina ||
                datosPagina.totalPaginas !== totalPaginas ||
                datosPagina.totalRegistros !== totalRegistros
            ) {
                throw new Error(
                    "Cambio o inconsistencia de paginacion " +
                    "en pagina " + pagina
                );
            }

            const esperadas = Math.min(
                CONFIG.filasPorPagina,
                totalRegistros -
                (pagina - 1) * CONFIG.filasPorPagina
            );

            if (datosPagina.filas.length !== esperadas) {
                throw new Error(
                    "Pagina " + pagina +
                    ": se esperaban " + esperadas +
                    " filas, pero llegaron " +
                    datosPagina.filas.length
                );
            }

            for (const fila of datosPagina.filas) {
                if (
                    normalizar(fila[5]) !==
                        "INFORME TECNICO" ||
                    !esDarhRegional(fila[10], region)
                ) {
                    throw new Error(
                        "Documento no correspondiente " +
                        "a DARH regional en pagina " +
                        pagina
                    );
                }

                resultados.push([
                    ...fila,
                    pagina,
                    region.nombre
                ]);
            }

            console.log(
                "Pagina " + pagina +
                "/" + totalPaginas +
                " | Recuperadas: " +
                datosPagina.filas.length +
                " | Acumulado: " +
                resultados.length
            );

            if (pagina < totalPaginas) {
                await esperar(CONFIG.esperaMs);
            }
        }

        // ==============================================
        // 9. VALIDACIONES FINALES
        // ==============================================

        if (resultados.length !== totalRegistros) {
            throw new Error(
                "Total descargado diferente del SSD."
            );
        }

        const procesos = resultados.map(
            fila => fila[2]
        );

        const procesosUnicos = new Set(procesos);

        const repetidos =
            resultados.length - procesosUnicos.size;

        console.log(
            "Numeros de proceso distintos:",
            procesosUnicos.size
        );

        console.log(
            "Procesos repetidos:",
            repetidos
        );

        if (repetidos > 0) {
            throw new Error(
                "Se detectaron procesos repetidos. " +
                "Revisar antes de exportar."
            );
        }

        // ==============================================
        // 10. CLASIFICAR POR FECHA
        // ==============================================

        const validos2026 = resultados.filter(
            fila => fechaValida2026(fila[8])
        );

        const excluidos = resultados.filter(
            fila => !fechaValida2026(fila[8])
        );

        console.log(
            "Informes con F.Doc durante 2026:",
            validos2026.length
        );

        console.log(
            "Registros excluidos por F.Doc:",
            excluidos.length
        );

        // ==============================================
        // 11. DESCARGAR ARCHIVOS
        // ==============================================

        descargarCSV(
            validos2026,
            "SSD_DARH_" +
            region.nombre +
            "_2026.csv"
        );

        if (excluidos.length > 0) {
            await esperar(1000);

            descargarCSV(
                excluidos,
                "SSD_DARH_" +
                region.nombre +
                "_EXCLUIDOS.csv"
            );
        }

        console.log(
            "===================================="
        );

        console.log(
            "EXTRACCION REGIONAL COMPLETADA"
        );

        console.log(
            "REGION:",
            region.nombre
        );

        console.log(
            "TOTAL SSD:",
            totalRegistros
        );

        console.log(
            "INFORMES 2026:",
            validos2026.length
        );

        console.log(
            "EXCLUIDOS:",
            excluidos.length
        );

        console.log(
            "===================================="
        );

    } catch (error) {
        console.error(
            "EXTRACCION DETENIDA:",
            error.message
        );
    }

})();
