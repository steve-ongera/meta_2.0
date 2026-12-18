from django.contrib import admin
from .models import Analysis, KnowledgeDocument, KnowledgeScreenshot

admin.site.register(KnowledgeDocument)
admin.site.register(KnowledgeScreenshot)
admin.site.register(Analysis)
