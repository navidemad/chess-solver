"""Makes ChessCam's INT8 model run on WebGPU: python3 tools/flatten-head.py <original.tflite> <output.tflite>

Two of its last layers take [1, 64, 256] and give [64, n]. LiteRT's CPU code allows it, its WebGPU code (2.6.0) refuses
the whole model. A reshape to [64, 256] is added before them. The weights do not change, nor do the results on the CPU.
"""
import struct
import sys

FULLY_CONNECTED, RESHAPE = 9, 22


class Reader:
    """The little of the FlatBuffers format needed here. Fields are numbered as in TFLite's schema."""

    def __init__(self, data):
        self.data = bytearray(data)

    def get(self, kind, at):
        return struct.unpack_from("<" + kind, self.data, at)[0]

    def field(self, table, i):
        vtable = table - self.get("i", table)
        if i >= (self.get("H", vtable) - 4) // 2:
            return 0
        offset = self.get("H", vtable + 4 + 2 * i)
        return table + offset if offset else 0

    def ref(self, table, i):
        at = self.field(table, i)
        return at + self.get("I", at) if at else 0

    def items(self, table, i):
        at = self.ref(table, i)
        return [at + 4 + 4 * k for k in range(self.get("I", at))] if at else []

    def tables(self, table, i):
        return [at + self.get("I", at) for at in self.items(table, i)]

    def ints(self, table, i):
        return [self.get("i", at) for at in self.items(table, i)]

    def byte(self, table, i):
        at = self.field(table, i)
        return self.data[at] if at else 0

    def uint(self, table, i):
        at = self.field(table, i)
        return self.get("I", at) if at else 0


class Writer:
    """New tables, put before the old ones as FlatBuffers only point forward. Targets are old addresses or new names."""

    def __init__(self):
        self.data = bytearray()
        self.at = {}
        self.links = []

    def align(self, size):
        self.data += bytes(-len(self.data) % size)

    def link(self, target):
        self.links.append((len(self.data), target))
        self.data += bytes(4)

    def table(self, name, fields):
        count = max(fields) + 1
        offsets = [0] * count
        for k, i in enumerate(sorted(fields)):
            offsets[i] = 4 + 4 * k
        self.align(4)
        vtable = len(self.data)
        self.data += struct.pack(f"<HH{count}H", 4 + 2 * count, 4 + 4 * len(fields), *offsets)
        self.align(4)
        self.at[name] = len(self.data)
        self.data += struct.pack("<i", len(self.data) - vtable)
        for i in sorted(fields):
            kind, value = fields[i]
            if kind == "ref":
                self.link(value)
            else:
                self.data += struct.pack("<I", value)

    def vector(self, name, values, link=True):
        self.align(4)
        self.at[name] = len(self.data)
        self.data += struct.pack("<I", len(values))
        for value in values:
            if link:
                self.link(value)
            else:
                self.data += struct.pack("<i", value)


def main(source, target):
    old = Reader(open(source, "rb").read())
    model = old.get("I", 0)
    codes = [max(old.byte(t, 0), old.uint(t, 3)) for t in old.tables(model, 1)]
    (graph,) = old.tables(model, 2)
    tensors, ops = old.tables(graph, 0), old.tables(graph, 3)
    shape = lambda tensor: old.ints(tensors[tensor], 0)
    code = lambda op: codes[old.uint(op, 0)]
    first = lambda op: old.ints(op, 1)[0]
    result = lambda op: old.ints(op, 2)[0]

    flattening = [i for i, op in enumerate(ops) if code(op) == FULLY_CONNECTED and len(shape(first(op))) != len(shape(result(op)))]
    if not flattening:
        sys.exit("Nothing to change in this model")
    (wide,) = {first(ops[i]) for i in flattening}
    flat = shape(wide)[1:]
    # Another reshape to the same shape, whose settings are reused
    example = next(op for op in ops if code(op) == RESHAPE and shape(result(op)) == flat)
    for i in flattening:
        struct.pack_into("<i", old.data, old.items(ops[i], 1)[0], len(tensors))

    refs = lambda table, ids: {i: ("ref", old.ref(table, i)) for i in ids if old.ref(table, i)}
    new = Writer()
    new.table("model", refs(model, [1, 3, 4, 5, 6, 7]) | {0: ("int", old.uint(model, 0)), 2: ("ref", "graphs")})
    new.vector("graphs", ["graph"])
    new.table("graph", refs(graph, [1, 2, 4]) | {0: ("ref", "tensors"), 3: ("ref", "ops")})
    new.vector("tensors", tensors + ["flat"])
    new.vector("ops", ops[: flattening[0]] + ["reshape"] + ops[flattening[0] :])
    like = tensors[result(example)]
    new.table("flat", refs(like, [0, 3]) | refs(tensors[wide], [4]) | {1: ("int", old.byte(tensors[wide], 1))})
    new.table("reshape", refs(example, [4]) | {
        0: ("int", old.uint(example, 0)), 1: ("ref", "inputs"), 2: ("ref", "outputs"), 3: ("int", old.byte(example, 3))
    })
    new.vector("inputs", [wide, old.ints(example, 1)[1]], link=False)
    new.vector("outputs", [len(tensors)], link=False)
    # The weights were aligned for fast reading, and must stay so
    new.align(64)

    # Everything sits after the 8 bytes of the header
    for at, to in new.links:
        address = new.at[to] + 8 if isinstance(to, str) else to + len(new.data)
        struct.pack_into("<I", new.data, at, address - (at + 8))
    with open(target, "wb") as file:
        file.write(struct.pack("<I", new.at["model"] + 8) + old.data[4:8] + new.data + old.data[8:])


main(*sys.argv[1:3])
