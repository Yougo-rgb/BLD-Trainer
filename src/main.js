import { TwistyPlayer } from "https://cdn.cubing.net/v0/js/cubing/twisty";
import { Alg } from "https://cdn.cubing.net/v0/js/cubing/alg";
// import * as cubeSolver from 'cube-solver';

document.addEventListener("DOMContentLoaded", async () => {
    let f;

    let state = {
        edges: [],
        corners: [],
        ban: [],
        scramble_comm: [],
        scramble: ""
    }
    /**
     * Fetch all the commutators.
     * 
     * @async
     */
    async function loadAllComms(){
        try {
            const [edges, corners] = await Promise.all([
                fetch("data/commutator/edges.json").then(r => r.json()),
                fetch("data/commutator/corners.json").then(r => r.json())
            ]);
            state.edges = edges;
            state.corners = corners;
            // console.log(edges)
            // console.log(corners)

            edges.forEach(alg => {
                //console.log(alg.names)
            });
            // let f = edges.filter(alg => alg.target.includes("UR"));
            f = edges.filter(alg => alg.target.includes("DB"));
            console.log(f);
        } catch (error) {
            console.error("Failed to load commutator data:", error);
        }

        return f;
    }

    async function ff() {
        // let aaa = await loadAllComms()
        // console.log(aaa);
        console.log(state.edges)
        state.edges.forEach(e => {
            const player = new TwistyPlayer({
                puzzle: "3x3x3",
                // experimentalSetupAlg: "x",
                alg: e.algorithm,
                hintFacelets: "none",
                backView: "top-right",
                background: "none"    
            });
            const p = document.createElement("p");
            p.textContent = e.names.join(" / ");
            document.body.appendChild(p);
            document.body.appendChild(player);
        })
    }

    async function applayScramble(scramble=state.scramble) {
        const player = new TwistyPlayer({
            puzzle: "3x3x3",
            // experimentalSetupAlg: "x",
            alg: scramble,
            hintFacelets: "none",
            backView: "top-right",
            background: "none"    
        });
        document.body.appendChild(player);
    }

    await loadAllComms();
    // await ff();

    const edge_piece_converter = {
       "UB": ["UB", "BU"],
       "BU": ["BU", "UB"],
    
       "UR": ["UR", "RU"],
       "RU": ["RU", "UR"],
    
       "UF": ["UF", "FU"],
       "FU": ["FU", "UF"],
    
       "UL": ["UL", "LU"],
       "LU": ["LU", "UL"],
    
       "LF": ["LF", "FL"],
       "FL": ["FL", "LF"],
    
       "LD": ["LD", "DL"],
       "DL": ["DL", "LD"],
    
       "LB": ["LB", "BL"],
       "BL": ["BL", "LB"],
    
       "FR": ["FR", "RF"],
       "RF": ["RF", "FR"],
    
       "FD": ["FD", "DF"],
       "DF": ["DF", "FD"],
    
       "RB": ["RB", "BR"],
       "BR": ["BR", "RB"],
    
       "RD": ["RD", "DR"],
       "DR": ["DR", "RD"],
    
       "BD": ["BD", "DB"],
       "DB": ["DB", "BD"],
    }

    
    const edge_piece = [
        "UB", "BU",
        "UR", "RU",
        "UF", "FU",
        "UL", "LU",
        "LF", "FL",
        "LD", "DL",
        "LB", "BL",
        "FR", "RF",
        "FD", "DF",
        "RB", "BR",
        "RD", "DR",
        "BD", "DB"
    ];
    
    // function randomPiece() {
    //     return edge_piece_converter
    // }
    
    function randomCommByBuffer0(buffer="UF", piece="UB") {
       const filtered = state.edges.filter(e =>
           e.target.includes(buffer, piece) && 
           state.ban.every(p => !e.target.includes(9))
       );
    
       const randomEdge = filtered[Math.floor(Math.random() * filtered.length)];
       state.scramble_comm.push(randomEdge);
       state.scramble += randomEdge.algorithm + " ";
       return randomEdge;
    }
    let skibidisigma =[]
    function randomCommByBuffer(buffer = "UF") {
        console.log("\n----- Debut Random Commutateur ----\n")
        removeEdgePair(buffer);
        let idx = Math.floor(Math.random() * edge_piece.length);
        let piece = edge_piece[idx];
        console.log("je vais me tuer bientoto", idx, piece, edge_piece)
        // removeEdgePair(piece);

        const filtered = state.edges.filter(e =>
            // (e.target[0] === buffer || e.target[1] === buffer) &&
            // (e.target[2] === piece || e.target[3] === piece) &&
            // state.ban.every(p => !e.target.includes(p))
            e.target.includes(buffer) &&
            e.target.includes(piece) &&
            state.ban.every(p => !e.target.includes(p))
        );

        state.ban.push(piece);
        console.log("BANNNNN", state.ban);

        console.log("FILLLLTREE", filtered)

        if (filtered.length === 0) {
            console.warn("Aucun commutateur trouvé pour", piece);
            return null;
        }

        const randomEdge = filtered[Math.floor(Math.random() * filtered.length)];

        randomEdge.target.forEach(t => {
            if (
                t !== buffer &&
                t !== inverseEdge(buffer)
            ) {
                const id = pieceId(t);

                if (!state.ban.includes(id)) {
                    state.ban.push(id);
                }

                removeEdgePair(t);
            }
        });

        console.log("EEEEEEEE", randomEdge)
        // removeEdgePair(randomEdge.target[4]);
        skibidisigma.push(piece)
        skibidisigma.push(randomEdge.target[4])
        console.log("GGDGGDGGDGGDGGGDGGDGGDG", skibidisigma.sort());

        state.scramble_comm.push(randomEdge);
        state.scramble += randomEdge.algorithm + " ";

        return {
            piece,
            commutator: randomEdge
        };
    }

    function pieceId(edge) {
        return edge.split("").sort().join("");
    }

    function inverseEdge(edge) {
        return edge[1] + edge[0];
    }

    async function solve(s) {
        await cubeSolver.initialize('kociemba');
        const solution = cubeSolver.solve(s, 'kociemba');
        console.log(solution);
        return solution;
    }

    async function invertS(s) {
        const scramble = new Alg(s);
        let inverted = scramble.invert().simplify({ cancel: true }).toString();

        inverted = inverted.replace(/2'/g, "2");

        console.log(inverted);
        return inverted;
    }
    console.log("scramble", state.scramble);
    console.log(randomCommByBuffer("UF"));
    console.log(randomCommByBuffer("UF"));
    console.log(randomCommByBuffer("UF"));
    console.log(randomCommByBuffer("UF"));
    console.log(randomCommByBuffer("UF"));
    console.log("scramble_comm", state.scramble_comm);
    console.log("scramble", state.scramble);
    await applayScramble()
    let sdfg = await solve(state.scramble);
    await applayScramble(sdfg);
    let fff = await invertS(sdfg);
    await applayScramble(fff);
    console.log("\nstate.scramble:\n", state.scramble);
    console.log("\nsdfg: \n", sdfg);
    console.log("\nfff: \n", fff);


    function removeEdgePair(piece) {
        console.log(piece)
        console.log("avant remove ahhhh", edge_piece)
        const id = piece.split("").sort().join("");

        for (let i = edge_piece.length - 1; i >= 0; i--) {
            if (edge_piece[i].split("").sort().join("") === id) {
                edge_piece.splice(i, 1);
            }
        }
    }

    function randomEdgeBuffer() {
        let idx = Math.floor(Math.random() * edge_piece.length);
        let piece = edge_piece[idx];
        // edge_piece.splice(idx, 1);
        console.log(piece);
        console.log(edge_piece);

        removeEdgePair(piece);

        return piece;
    }
});