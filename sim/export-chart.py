import json
import sys

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
from matplotlib.ticker import FuncFormatter


def main():
    output_path = sys.argv[1]
    data = json.load(sys.stdin)
    figure, axis = plt.subplots(figsize=(8.5, 5.2))
    line_styles = ["-", "--", "-.", ":", (0, (5, 2, 1, 2))]
    markers = ["o", "s", "^", "D", "v"]

    for index, series in enumerate(data["series"]):
        points = series["points"]
        axis.plot(
            [point["x"] for point in points],
            [point["y"] for point in points],
            color="black",
            linestyle=line_styles[index % len(line_styles)],
            marker=markers[index % len(markers)],
            markerfacecolor="white",
            markeredgecolor="black",
            linewidth=1.5,
            label=series["name"],
        )

    axis.set_xlabel(data["xLabel"])
    axis.set_ylabel("Laimėjimų dalis (%)")
    axis.set_ylim(0, 100)
    axis.set_yticks(range(0, 101, 10))
    axis.xaxis.set_major_formatter(
        FuncFormatter(lambda value, _: f"{value:g}".replace(".", ","))
    )
    axis.grid(axis="y", color="0.82", linewidth=0.7)
    axis.legend(frameon=False)
    figure.tight_layout()
    figure.savefig(output_path, format="pdf")
    plt.close(figure)


if __name__ == "__main__":
    main()
