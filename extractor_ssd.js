(async function () {
    "use strict";

    // ==========================================
    // CONFIGURACION
    // ==========================================

    const ANO = 2026;
    const ESPERA_MS = 2000;
    const TAMANO_PAGINA = 25;

    const formulario = document.forms[0];

    if (!formulario || formulario.name !== "Frmingreso") {
        console.error("No se encontro el formulario SSD.");
        return;
    }

    const url = new URL(
        "formulario_consultapartes.asp",
        window.location.href
    );

    const datosBase = new FormData(formulario);

    // Validar filtros antes de consultar
    if (
        datosBase.get("cboano") !== String(ANO) ||
        datosBase.get("CboTipo_Dcto") !== "69" ||
        datosBase.get("CboRegion") !== "13" ||
        datosBase.get("HTxtOrigen_Cod") !== "5720" ||
        datosBase.get("RdbTipoOrigen") !==
            "documentos_op.dop_tipo_origen%3D%27D%27"
    ) {
        console.error(
            "Los filtros no corresponden a la consulta " +
            "DARH central, Informe Tecnico, 2026."
        );
        return;
    }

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
        "Pagina SSD"
    ];

    const resultados = [];

    function limpiar(texto) {
        return String(texto || "")
            .replace(/\s+/g, " ")
            .trim();
    }

    function esperar(ms) {
        return new Promise(resolve =>
            setTimeout(resolve, ms)
        );
    }

    function fechaValida2026(fecha) {
        const partes = fecha.match(
            /^(\d{2})\/(\d{2})\/(\d{4})$/
        );

        if (!partes) return false;

        const dia = Number(partes[1]);
        const mes = Number(partes[2]);
        const ano = Number(partes[3]);

        const fechaReal = new Date(
            Date.UTC(ano, mes - 1, dia)
        );

        return (
            ano === ANO &&
            fechaReal.getUTCFullYear() === ano &&
            fechaReal.getUTCMonth() === mes - 1 &&
            fechaReal.getUTCDate() === dia
        );
    }

    function analizarRespuesta(html) {
        const doc = new DOMParser().parseFromString(
            html,
            "text/html"
        );

        const texto = limpiar(doc.body.textContent);

        const coincidenciaPaginas = texto.match(
            /P[aá]gina\s+\d+\s+de\s+(\d+)/i
        );

        const coincidenciaTotal = texto.match(
            /Total\s+Registros\s*:\s*(\d+)/i
        );

        if (!coincidenciaPaginas ||
            !coincidenciaTotal) {
            throw new Error(
                "No se pudieron identificar los totales SSD."
            );
        }

        const totalPaginas = Number(
            coincidenciaPaginas[1]
        );

        const totalRegistros = Number(
            coincidenciaTotal[1]
        );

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
            totalPaginas,
            totalRegistros,
            filas
        };
    }

    async function consultarPagina(pagina) {
        const datos = new URLSearchParams();

        for (const [clave, valor] of datosBase.entries()) {
            datos.append(clave, valor);
        }

        datos.set("whichpage", String(pagina));
        datos.set("sqlQuery", "");
        datos.set("HTxtSeguro", "1");

        const respuesta = await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type":
                    "application/x-www-form-urlencoded"
            },
            body: datos.toString(),
            signal: AbortSignal.timeout(30000)
        });

        if (!respuesta.ok) {
            throw new Error(
                "HTTP " + respuesta.status +
                " en pagina " + pagina
            );
        }

        const html = await respuesta.text();

        return analizarRespuesta(html);
    }

    function prepararCelda(valor) {
        let texto = String(valor ?? "");

        // Evitar interpretacion como formula en Excel
        if (/^[=+\-@\t\r]/.test(texto)) {
            texto = "'" + texto;
        }

        return '"' +
            texto.replace(/"/g, '""') +
            '"';
    }

    try {
        console.log(
            "INICIANDO EXTRACCION SSD DARH CENTRAL"
        );

        // ======================================
        // PRIMERA PAGINA
        // ======================================

        const primera = await consultarPagina(1);

        const totalPaginas = primera.totalPaginas;
        const totalRegistros = primera.totalRegistros;

        if (
            !Number.isInteger(totalPaginas) ||
            !Number.isInteger(totalRegistros) ||
            totalPaginas < 1 ||
            totalRegistros < 1 ||
            totalPaginas !==
                Math.ceil(totalRegistros / TAMANO_PAGINA)
        ) {
            throw new Error(
                "Totales de paginacion inconsistentes."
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

        // ======================================
        // RECORRER PAGINAS
        // ======================================

        for (
            let pagina = 1;
            pagina <= totalPaginas;
            pagina++
        ) {
            const datosPagina = pagina === 1
                ? primera
                : await consultarPagina(pagina);

            if (
                datosPagina.totalPaginas !== totalPaginas ||
                datosPagina.totalRegistros !== totalRegistros
            ) {
                throw new Error(
                    "El total del SSD cambio durante " +
                    "la extraccion. Pagina " + pagina
                );
            }

            const esperadas = Math.min(
                TAMANO_PAGINA,
                totalRegistros -
                    (pagina - 1) * TAMANO_PAGINA
            );

            if (datosPagina.filas.length !== esperadas) {
                throw new Error(
                    "Pagina " + pagina +
                    ": se esperaban " + esperadas +
                    " filas y llegaron " +
                    datosPagina.filas.length
                );
            }

            for (const fila of datosPagina.filas) {
                if (
                    fila[5] !== "INFORME TECNICO" ||
                    !fila[10].includes(
                        "DEPARTAMENTO ADMINISTRACION " +
                        "DE RECURSOS HIDRICOS"
                    )
                ) {
                    throw new Error(
                        "Documento inesperado en pagina " +
                        pagina
                    );
                }

                resultados.push([
                    ...fila,
                    pagina
                ]);
            }

            console.log(
                "Pagina " + pagina +
                "/" + totalPaginas +
                " | Filas: " +
                datosPagina.filas.length +
                " | Acumulado: " +
                resultados.length
            );

            if (pagina < totalPaginas) {
                await esperar(ESPERA_MS);
            }
        }

        // ======================================
        // VALIDACION FINAL
        // ======================================

        if (resultados.length !== totalRegistros) {
            throw new Error(
                "Total descargado distinto del SSD."
            );
        }

        const fuera2026 = resultados.filter(
            fila => !fechaValida2026(fila[8])
        );

        console.log(
            "Registros fuera de F.Doc 2026:",
            fuera2026.length
        );

        const procesos = resultados.map(
            fila => fila[2]
        );

        const procesosUnicos = new Set(procesos);

        console.log(
            "Numeros de proceso distintos:",
            procesosUnicos.size
        );

        console.log(
            "Procesos repetidos:",
            resultados.length - procesosUnicos.size
        );

        if (fuera2026.length > 0) {
            throw new Error(
                "Existen documentos con F.Doc fuera de 2026."
            );
        }

        if (procesosUnicos.size !== resultados.length) {
            throw new Error(
                "Se detectaron numeros de proceso repetidos. " +
                "Revisar antes de generar el archivo."
            );
        }

        // ======================================
        // GENERAR CSV
        // ======================================

        const contenido = [
            encabezados,
            ...resultados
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

        const enlace = document.createElement("a");

        const direccionArchivo =
            URL.createObjectURL(archivo);

        enlace.href = direccionArchivo;

        enlace.download =
            "SSD_DARH_CENTRAL_2026_COMPLETO.csv";

        document.body.appendChild(enlace);

        enlace.click();
        enlace.remove();

        setTimeout(() => {
            URL.revokeObjectURL(direccionArchivo);
        }, 60000);

        console.log(
            "EXTRACCION COMPLETADA CORRECTAMENTE"
        );

        console.log(
            "TOTAL REGISTROS:",
            resultados.length
        );

    } catch (error) {
        console.error(
            "EXTRACCION DETENIDA:",
            error.message
        );
    }

})();
