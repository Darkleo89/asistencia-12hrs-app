const API_KEY = "AIzaSyD4BaXf-WdypiLE2uJ_n0-OL3aprGFFSs8"; 

function consolidarYGenerarResumen() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hAsis = ss.getSheetByName("BdAsistencia");
  const hDocs = ss.getSheetByName("BDDocumentos");
  const hDest = ss.getSheetByName("Resumen_IA");
  const hClientes = ss.getSheetByName("Clientes");
  
  if (!hAsis || !hDocs || !hDest || !hClientes) return;

  const datosDest = hDest.getDataRange().getValues();
  const datosClientes = hClientes.getDataRange().getValues();

  // Diccionario para BuscarV rápido y ahorrar memoria
  const dictClientes = {};
  datosClientes.forEach(fila => {
    dictClientes[String(fila[0]).trim()] = fila[1];
  });

  for (let i = 1; i < datosDest.length; i++) {
    const fechaControl = datosDest[i][1]; 
    const idCliente = String(datosDest[i][2]).trim();    
    const estatus = datosDest[i][4];       

    // Saltamos si ya está procesado para evitar saturar la API
    if (estatus === "Completado" || estatus === "Sin Datos" || !fechaControl || !idCliente) continue;

    const nombreClienteReal = dictClientes[idCliente] || idCliente;
    const fechaObj = new Date(fechaControl);
    const mes = fechaObj.getMonth();
    const anio = fechaObj.getFullYear();
    let textoAcumulado = "";

    // Consolidación optimizada
    const dataAsis = hAsis.getDataRange().getValues();
    dataAsis.forEach(row => {
      let f = new Date(row[2]); 
      if (String(row[1]).trim() === idCliente && f.getMonth() === mes && f.getFullYear() === anio) {
        if (row[18]) textoAcumulado += "- " + row[18] + "\n";
      }
    });

    const dataDocs = hDocs.getDataRange().getValues();
    dataDocs.forEach(row => {
      let f = new Date(row[4]); 
      if (String(row[1]).trim() === idCliente && f.getMonth() === mes && f.getFullYear() === anio) {
        if (row[20]) textoAcumulado += "- " + row[20] + "\n";
      }
    });

    if (textoAcumulado.trim().length > 10) {
      const respuestaIA = llamarGeminiAI_Seguro(textoAcumulado, nombreClienteReal);
      
      // Si la IA nos pide esperar por cuota
      if (respuestaIA.includes("REINTENTAR")) {
        Utilities.sleep(5000); // Pausa 5 segundos y salta a la siguiente para no bloquearse
        continue;
      }

      hDest.getRange(i + 1, 4).setValue(respuestaIA); 
      hDest.getRange(i + 1, 5).setValue("Completado");
      Utilities.sleep(2000); // Pausa obligatoria de 2 seg entre peticiones para evitar errores de Google
    } else {
      hDest.getRange(i + 1, 4).setValue("Sin incidencias suficientes para " + nombreClienteReal);
      hDest.getRange(i + 1, 5).setValue("Sin Datos");
    }
  }
}

function llamarGeminiAI_Seguro(texto, clienteNombre) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + API_KEY;
  
  const payload = {
    "contents": [{
      "parts": [{ 
        "text": [
          "Actúa como un Gerente de Seguridad Privada con 15 años de experiencia en gestión de activos y análisis de riesgo.",
          "Contexto: el texto cierra un Reporte de Nivel de Servicio dirigido a un proveedor externo. Se integra directamente al final de un reporte extenso, así que no lleva saludo, despedida ni firma.",
          "Tarea: resume el desempeño de los elementos y servicios de seguridad en cobertura de servicio, puntualidad, cumplimiento de consignas y reportes de incidentes.",
          "Objetivo: el proveedor debe entender qué se cumplió y qué no, basándose en hechos observados.",
          "Tono: natural, fluido y formal, sin juicios de valor. En lugar de bueno, malo, excelente o pésimo, usa conforme a protocolo, dentro de parámetros o desviación.",
          "Formato: párrafos de texto simple, sin emojis, negritas ni otros símbolos de formato.",
          "Cliente: " + clienteNombre,
          "INCIDENCIAS A RESUMIR:\n" + texto
        ].join("\n\n") 
      }]
    }],
    "generationConfig": {
      "temperature": 0.1,
      "maxOutputTokens": 4000 
    }
  };

  const opciones = {
    "method": "POST",
    "contentType": "application/json",
    "payload": JSON.stringify(payload),
    "muteHttpExceptions": true
  };

  try {
    const respuesta = UrlFetchApp.fetch(url, opciones);
    const code = respuesta.getResponseCode();
    const json = JSON.parse(respuesta.getContentText());

    if (code === 429) return "REINTENTAR: Cuota excedida";

    // CORRECCIÓN CRÍTICA DE RUTA:
    // Accedemos a candidates[0] -> content -> parts[0] -> text
    if (json.candidates && json.candidates[0].content && json.candidates[0].content.parts) {
      return json.candidates[0].content.parts[0].text;
    } else {
      Logger.log("Error en estructura: " + respuestaTexto);
      return "Error: Estructura de respuesta no válida.";
    }
  } catch (e) {
    Logger.log("Error de conexión: " + e.toString());
    return "Error técnico en la fila.";
  }
}