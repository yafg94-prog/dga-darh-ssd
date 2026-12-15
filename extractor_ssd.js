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
    const resultados = [];

    function limpiar(texto) {
        return texto.replace(/\s+/g, " ").trim();
    }

    function extraerTabla(html) {
        const documento = new DOMParser().parseFromString(
            html,
            "text/html"
        );

        const tablas = [...documento.querySelectorAll("table")];

        const tabla = tablas.find(t => {
            const texto = limpiar(t.innerText || t.textContent);
            return texto.includes("Originado") &&
                   texto.includes("Asunto");
        });

        if (!tabla) {
            throw new Error(
                "No se encontro la tabla de resultados."
            );
        }

        const filas = [...tabla.querySelectorAll("tr")];

        return filas
            .map(fila =>
                [...fila.querySelectorAll("td")]
                    .map(celda =>
                        limpiar(celda.textContent)
                    )
            )
            .filter(fila =>
                fila.length >= 10 &&
                /^\d+$/.test(fila[0])
            );
    }

    for (const pagina of paginas) {

        console.log("Consultando pagina:", pagina);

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

        resultados.push(...filas);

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
        console.warn(
            "Se esperaban 50 filas. Revisar resultados."
        );
        return;
    }

    const csv = resultados
        .map(fila =>
            fila.map(valor =>
                '"' + valor.replace(/"/g, '""') + '"'
            ).join(";")
        )
        .join("\r\n");

    const archivo = new Blob(
        ["\uFEFF" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const enlace = document.createElement("a");

    enlace.href = URL.createObjectURL(archivo);
    enlace.download = "SSD_DARH_PRUEBA_2_PAGINAS.csv";

    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();

    URL.revokeObjectURL(enlace.href);

    console.log("Archivo CSV generado.");

})();
