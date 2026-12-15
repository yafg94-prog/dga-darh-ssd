(async function () {
    "use strict";

    const formulario = document.forms[0];

    if (!formulario || formulario.name !== "Frmingreso") {
        console.error("No se encontro el formulario del SSD.");
        return;
    }

    const url = new URL(
        "formulario_consultapartes.asp",
        window.location.href
    );

    const datosBase = new FormData(formulario);

    const paginas = [1, 2];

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

    function extraerTabla(html) {

        const documento = new DOMParser().parseFromString(
            html,
            "text/html"
        );

        const tablas = [
            ...documento.querySelectorAll("table")
        ];

        const tabla = tablas.find(t => {
            const texto = limpiar(t.textContent);

            return texto.includes("Originado") &&
                   texto.includes("Asunto") &&
                   texto.includes("F.Doc");
        });

        if (!tabla) {
            throw new Error(
                "No se encontro la tabla de resultados."
            );
        }

        const filas = [
            ...tabla.querySelectorAll("tr")
        ];

        return filas
            .map(fila =>
                [...fila.querySelectorAll("td")]
                    .map(celda =>
                        limpiar(celda.textContent)
                    )
            )
            .filter(fila =>
                fila.length === 17 &&
                /^\d+$/.test(fila[0])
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
            ano === 2026 &&
            fechaReal.getUTCFullYear() === ano &&
            fechaReal.getUTCMonth() === mes - 1 &&
            fechaReal.getUTCDate() === dia
        );
    }

    function prepararCelda(valor) {

        const texto = String(valor ?? "");

        return '"' +
            texto.replace(/"/g, '""') +
            '"';
    }

    try {

        for (const pagina of paginas) {

            console.log(
                "Consultando pagina:",
                pagina
            );

            const datos = new URLSearchParams();

            for (const [clave, valor] of datosBase.entries()) {
                datos.append(clave, valor);
            }

            datos.set(
                "whichpage",
                String(pagina)
            );

            datos.set("sqlQuery", "");
            datos.set("HTxtSeguro", "1");

            const respuesta = await fetch(url, {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type":
                        "application/x-www-form-urlencoded"
                },
                body: datos.toString()
            });

            if (!respuesta.ok) {
                throw new Error(
                    "Error HTTP: " + respuesta.status
                );
            }

            const html = await respuesta.text();

            const filas = extraerTabla(html);

            console.log(
                "Pagina",
                pagina,
                "- Filas:",
                filas.length
            );

            if (filas.length !== 25) {
                throw new Error(
                    "Cantidad inesperada de filas en pagina " +
                    pagina
                );
            }

            for (const fila of filas) {

                if (
                    limpiar(fila[5]) !== "INFORME TECNICO"
                ) {
                    throw new Error(
                        "Tipo documental inesperado."
                    );
                }

                resultados.push([
                    ...fila,
                    pagina
                ]);
            }

            if (pagina !== paginas[paginas.length - 1]) {

                await new Promise(resolve =>
                    setTimeout(resolve, 1500)
                );
            }
        }

        console.log(
            "TOTAL FILAS RECUPERADAS:",
            resultados.length
        );

        if (resultados.length !== 50) {
            throw new Error(
                "No se recuperaron las 50 filas esperadas."
            );
        }

        const fechas2026 = resultados.filter(
            fila => fechaValida2026(fila[8])
        );

        console.log(
            "Informes con F.Doc durante 2026:",
            fechas2026.length
        );

        const identificadores = resultados.map(
            fila => fila[2]
        );

        const unicos = new Set(identificadores);

        console.log(
            "Numeros de proceso distintos:",
            unicos.size
        );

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
            "SSD_DARH_PRUEBA_2_PAGINAS_V2.csv";

        document.body.appendChild(enlace);

        enlace.click();

        enlace.remove();

        setTimeout(() => {
            URL.revokeObjectURL(direccionArchivo);
        }, 60000);

        console.log(
            "Archivo CSV generado correctamente."
        );

    } catch (error) {

        console.error(
            "ERROR EN EXTRACCION:",
            error.message
        );
    }

})();
