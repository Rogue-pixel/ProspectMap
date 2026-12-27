import time
from django.core.management.base import BaseCommand, CommandError
from apps.leads.ingestion import BENGALURU_LOCALITIES, CATEGORY_TAGS, ingest_locality


class Command(BaseCommand):
    help = "Ingest real Bengaluru leads from OpenStreetMap Overpass API into Neon PostgreSQL."

    def add_arguments(self, parser):
        parser.add_argument(
            "--category",
            type=str,
            default="gyms",
            help=f"Business category: {', '.join(CATEGORY_TAGS.keys())}",
        )
        parser.add_argument(
            "--locality",
            type=str,
            default="all",
            help=f"Specific locality or 'all': {', '.join(BENGALURU_LOCALITIES.keys())}",
        )

    def handle(self, *args, **options):
        category = options["category"].lower()
        locality_arg = options["locality"]

        if category not in CATEGORY_TAGS:
            raise CommandError(f"Invalid category '{category}'. Choose from: {', '.join(CATEGORY_TAGS)}")

        if locality_arg.lower() == "all":
            targets = list(BENGALURU_LOCALITIES.keys())
        elif locality_arg in BENGALURU_LOCALITIES:
            targets = [locality_arg]
        else:
            raise CommandError(
                f"Invalid locality '{locality_arg}'. Choose from: {', '.join(BENGALURU_LOCALITIES)}"
            )

        total_created = 0
        total_updated = 0

        for idx, loc in enumerate(targets):
            self.stdout.write(f"Fetching {category} in {loc}...")
            result = ingest_locality(category, loc)
            total_created += result["created"]
            total_updated += result["updated"]
            if idx < len(targets) - 1:
                time.sleep(1)

        self.stdout.write(
            self.style.SUCCESS(
                f"Done! Created {total_created} new and updated {total_updated} existing {category} leads."
            )
        )