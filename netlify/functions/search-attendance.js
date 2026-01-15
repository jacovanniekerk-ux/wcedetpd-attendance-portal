const fs = require('fs');
const path = require('path');

/**
 * Netlify Function to filter records from a LOCAL CSV file.
 * This version removes the dependency on Google Sheets for maximum security/speed.
 */
exports.handler = async (event) => {
    // CORS Headers
    const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Content-Type": "application/json"
    };

    if (event.httpMethod === "OPTIONS") {
        return { statusCode: 200, headers };
    }

    const { identifier } = event.queryStringParameters;
    
    if (!identifier) {
        return { 
            statusCode: 400, 
            headers,
            body: JSON.stringify({ error: "Identification (PERSAL or ID) is required." }) 
        };
    }

    try {
        // 1. Locate and read the local CSV file
        // Ensure database.csv is in the same folder as this script
        const filePath = path.resolve(__dirname, 'database.csv');
        
        if (!fs.existsSync(filePath)) {
            throw new Error("Database file not found on server.");
        }

        const csvText = fs.readFileSync(filePath, 'utf8');

        // 2. High-performance CSV Parser
        const parseCSV = (text) => {
            const lines = text.split(/\r?\n/);
            if (lines.length === 0) return [];

            const splitRow = (rowText) => {
                const result = [];
                let current = '';
                let inQuotes = false;
                for (let i = 0; i < rowText.length; i++) {
                    const char = rowText[i];
                    if (char === '"' && rowText[i + 1] === '"') {
                        current += '"';
                        i++;
                    } else if (char === '"') {
                        inQuotes = !inQuotes;
                    } else if (char === ',' && !inQuotes) {
                        result.push(current);
                        current = '';
                    } else {
                        current += char;
                    }
                }
                result.push(current);
                return result;
            };

            const rawHeaders = splitRow(lines[0]);
            const fieldHeaders = rawHeaders.map(h => h.trim());
            const data = [];

            for (let i = 1; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;
                const values = splitRow(lines[i]);
                const row = {};
                for (let j = 0; j < fieldHeaders.length; j++) {
                    row[fieldHeaders[j]] = (values[j] || "").trim();
                }
                data.push(row);
            }
            return data;
        };

        const allRecords = parseCSV(csvText);
        const searchTerm = identifier.trim().toLowerCase();
        
        let userProfile = null;
        const attendedSessions = [];

        // 3. Search logic (filtering 100k records in memory)
        for (let i = allRecords.length - 1; i >= 0; i--) {
            const row = allRecords[i];
            
            const rowPersal = (row['PERSAL Number'] || "").toLowerCase();
            const rowID = (row['ID/Passport Number'] || "").toLowerCase();

            if (rowPersal === searchTerm || rowID === searchTerm) {
                if (!userProfile) {
                    userProfile = {
                        firstName: row['First Name'] || "Unknown",
                        lastName: row['Surname'] || "",
                        email: row['Email Address'] || "N/A",
                        school: row['Please select the school where you work.'] || "N/A",
                        identifier: identifier
                    };
                }

                attendedSessions.push({
                    date: row['Timestamp'] ? row['Timestamp'].split(' ')[0] : "N/A",
                    sessionName: row['Session Name'] || "Untitled Session",
                    level: row['Development Level'] || "N/A",
                    facilitator: row['Facilitator'] || "N/A",
                    district: row['Hosting District'] || "N/A"
                });
            }
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                profile: userProfile,
                sessions: attendedSessions
            })
        };

    } catch (error) {
        console.error("Local Search Error:", error.message);
        return { 
            statusCode: 500, 
            headers,
            body: JSON.stringify({ 
                error: "Internal search error.", 
                details: error.message 
            }) 
        };
    }
};