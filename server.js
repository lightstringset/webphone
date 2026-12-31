const https = require("https")
const fs = require("fs")
const path = require("path")
const {WebSocketServer} = require("ws")
const { fileURLToPath } = require("url")

const PORT = process.env.port || 3000
const PUBLIC_DIR = path.join(__dirname, "public")

const tlsOptions = {
    key: fs.readFileSync(path.join(__dirname, "key.pem")),
    cert: fs.readFileSync(path.join(__dirname, "cert.pem"))
}

const server = https.createServer(tlsOptions, (req, res) => {
    const reqPath = req.url === "/"?"/index.html": req.url.split("?")[0]
    const filePath = path.join(PUBLIC_DIR, reqPath)

    if(!filePath.startsWith(PUBLIC_DIR)){
        res.writeHead(403)
        res.end("Forbidden")
        return;
    }

    fs.readFile(filePath, (err, Content) => {
        if(err){
            res.writeHead(404)
            res.end("Not Found")
            return;
        }
        const ext = path.extname(filePath)
        const types = {
            ".html": "text/html charset=utf-8",
            ".css": "text/html charset=utf-8",
            ".js": "application/javascript charset=utf-8"
        }
        res.writeHead(200, {"Content-Type": types[ext] || "application/octet-stream"})
        res.end(Content)
    })    
});

const wss = new WebSocketServer({server})
const rooms = new Map()


function send(ws, payload){
    if(ws.readyState === ws.OPEN){
        ws.send(JSON.stringify(payload))
    }
}
wss.on("connection", (ws) => {
    let currentRoom = null
    ws.on("message", (raw) => {
        let msg;
        try{
            msg = JSON.parse(raw.toString()) 
        }catch{
            return;
        }
    

        if (msg.type === "join"){
            const roomId = String(msg.room || "default").trim() || "default";
            if(!rooms.has(roomId)){
                rooms.set(roomId, new Set())
            } 
            const peers = rooms.get(roomId)

            if(peers.size >= 2){
                send(ws, {type: "room-full"})
                return
            }

            currentRoom = roomId
            peers.add(ws)


            const isInitiator = peers.size === 1
            send(ws, {type: "joined", initiator: isInitiator})

            for(const peer of peers){
                if(peer != ws) send(peer, {type: "peer-joined"})
            }

            return;
        }

        if(!currentRoom) return;
        const peers = rooms.get(currentRoom)
        if(!peers) return;

        for(const peer of peers){
            if(peer !== ws) send(peer, msg)
        }
    })

    ws.on("close", () => {
        if(!currentRoom) return
        const peers = rooms.get(currentRoom)
        if(!peers) return

        peers.delete(ws)

        for(const peer of peers){
            send(peer, {type: "peer-left"})
        }

        if(peers.size === 0) rooms.delete(currentRoom)
    })
})
server.listen(PORT, ()=>{
    console.log(`Signaling AND Running at https://localhost:${PORT}`)
})