(async function () {
    "use strict";

    // ==========================================
    // CONFIGURACION
    // ==========================================

    const ANIO = 2026;

    const CODIGOS = [
        "ND", "NR", "UA", "VPC", "VT",
        "VP", "VC", "DE", "PT", "VUC"
    ];

    const PATRON_CODIGOS = new RegExp(
        "\\b(" + CODIGOS.join("|") +
        ")-\\d{4}-\\d+\\b",
        "gi"
    );

    const PATRON_DARH =
        /\bDARH\b|ADMINISTRACION DE RECURSOS HIDRICOS|ADMINISTRACION RECURSOS HIDRICOS/i;

    const PATRON_UNIDAD =
        /\bUNIDAD DE RECURSOS HIDRICOS\b/i;

    const ENCABEZADOS_NUEVOS = [
        "Clasificacion revisada",
        "Evidencia en origen",
        "Evidencia en asunto",
        "Evidencia en destino",
        "Codigos identificados",
        "Requiere revision",
        "Decision final"
    ];

    // ==========================================
    // FUNCIONES AUXILIARES
    // ==========================================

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

    function fecha2026(texto) {
        const partes = String(texto).match(
            /^(\d{2})\/(\d{2})\/(\d{4})$/
        );

        if (!partes) return false;

        const dia = Number(partes[1]);
        const mes = Number(partes[2]);
        const anio = Number(partes[3]);

        const fecha = new Date(
            Date.UTC(anio, mes - 1, dia)
        );

        return (
            anio === ANIO &&
            fecha.getUTCFullYear() === anio &&
            fecha.getUTCMonth() === mes - 1 &&
            fecha.getUTCDate() === dia
        );
    }

    // ==========================================
    // LEER CSV CON COMILLAS Y SALTOS DE LINEA
    // ==========================================

    function leerCSV(texto) {
        const filas = [];
        let fila = [];
        let campo = "";
        let entreComillas = false;

        texto = texto.replace(/^\uFEFF/, "");

        for (let i = 0; i < texto.length; i++) {
            const c = texto[i];

            if (c === '"') {
                if (
                    entreComillas &&
                    texto[i + 1] === '"'
                ) {
                    campo += '"';
                    i++;
                } else {
                    entreComillas = !entreComillas;
                }
            } else if (
                c === ";" &&
                !entreComillas
            ) {
                fila.push(campo);
                campo = "";
            } else if (
                (c === "\n" || c === "\r") &&
                !entreComillas
            ) {
                if (
                    c === "\r" &&
                    texto[i + 1] === "\n"
                ) {
                    i++;
                }

                fila.push(campo);

                if (fila.some(x => x !== "")) {
                    filas.push(fila);
                }

                fila = [];
                campo = "";
            } else {
                campo += c;
            }
        }

        if (entreComillas) {
            throw new Error(
                "CSV con comillas sin cerrar."
            );
        }

        if (campo !== "" || fila.length > 0) {
            fila.push(campo);
            filas.push(fila);
        }

        return filas;
    }

    // ==========================================
    // CLASIFICACION
    // ==========================================

    function clasificar(registro) {
        const origen = normalizar(
            registro["Originado"]
        );

        const asunto = normalizar(
            registro["Asunto"]
        );

        const destino = normalizar(
            registro["Destino"]
        );

        const origenDARH =
            PATRON_DARH.test(origen) ||
            PATRON_UNIDAD.test(origen);

        const asuntoDARH =
            PATRON_DARH.test(asunto);

        const destinoDARH =
            PATRON_DARH.test(destino) ||
            PATRON_UNIDAD.test(destino);

        const codigos = [
            ...new Set(
                asunto.match(PATRON_CODIGOS) || []
            )
        ];

        let clasificacion = "REVISION MANUAL";

        if (origenDARH) {
            clasificacion = "DARH IDENTIFICADO";
        } else if (asuntoDARH) {
            clasificacion = "REFERENCIA EXPLICITA DARH";
        } else if (
            destinoDARH ||
            codigos.length > 0
        ) {
            clasificacion = "POSIBLE DARH";
        }

        return {
            clasificacion,

            evidenciaOrigen:
                origenDARH ? "SI" : "NO",

            evidenciaAsunto:
                asuntoDARH ? "SI" : "NO",

            evidenciaDestino:
                destinoDARH ? "SI" : "NO",

            codigos: codigos.join(" | "),

            requiereRevision:
                origenDARH ? "NO" : "SI",

            decisionFinal:
                origenDARH
                    ? "INCLUIR"
                    : "PENDIENTE"
        };
    }

    // ==========================================
    // EXPORTAR CSV
    // ==========================================

    function escapar(valor) {
        let texto = String(valor ?? "");

        if (/^[=+\-@\t\r]/.test(texto)) {
            texto = "'" + texto;
        }

        return '"' +
            texto.replace(/"/g, '""') +
            '"';
    }

    function descargarCSV(
        encabezados,
        registros,
        nombre
    ) {
        const contenido = [
            encabezados,
            ...registros
        ];

        const csv = contenido
            .map(fila =>
                fila.map(escapar).join(";")
            )
            .join("\r\n");

        const blob = new Blob(
            ["\uFEFF" + csv],
            {
                type: "text/csv;charset=utf-8;"
            }
        );

        const url = URL.createObjectURL(blob);

        const enlace = document.createElement("a");

        enlace.href = url;
        enlace.download = nombre;

        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 60000);
    }

    // ==========================================
    // SELECCIONAR ARCHIVO LOCAL
    // ==========================================

    const selector = document.createElement("input");

    selector.type = "file";
    selector.accept = ".csv,text/csv";
    selector.style.display = "none";

    document.body.appendChild(selector);

    selector.addEventListener(
        "change",
        async function () {
            try {
                const archivo = selector.files[0];

                if (!archivo) return;

                const texto = await archivo.text();

                const filas = leerCSV(texto);

                if (filas.length < 2) {
                    throw new Error(
                        "El CSV no contiene registros."
                    );
                }

                const encabezados = filas[0];

                const requeridos = [
                    "N° Proc.",
                    "Tipo Doc.",
                    "F.Doc",
                    "Originado",
                    "Asunto",
                    "Destino"
                ];

                for (const campo of requeridos) {
                    if (!encabezados.includes(campo)) {
                        throw new Error(
                            "Falta columna: " + campo
                        );
                    }
                }

                const registros = filas.slice(1);

                const columnas = encabezados.length;

                if (
                    registros.some(
                        fila => fila.length !== columnas
                    )
                ) {
                    throw new Error(
                        "Se encontraron filas con columnas incompletas."
                    );
                }

                const objetos = registros.map(fila => {
                    const obj = {};

                    encabezados.forEach((campo, i) => {
                        obj[campo] = fila[i];
                    });

                    return obj;
                });

                const procesos = objetos.map(
                    r => r["N° Proc."]
                );

                const unicos = new Set(procesos);

                if (unicos.size !== objetos
