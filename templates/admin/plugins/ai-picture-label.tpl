<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" class="ai-picture-label-settings">
				<p>{say.intro}</p>
				<div class="mb-3">
					<label class="form-label" for="generated">{say.words-generated}</label>
					<input type="text" id="generated" name="generated" class="form-control" maxlength="80" placeholder="{say.generated}">
				</div>
				<div class="mb-3">
					<label class="form-label" for="altered">{say.words-altered}</label>
					<input type="text" id="altered" name="altered" class="form-control" maxlength="80" placeholder="{say.altered}">
				</div>
				<div class="form-check form-switch">
					<input type="checkbox" class="form-check-input" id="onlyGenerated" name="onlyGenerated">
					<label class="form-check-label" for="onlyGenerated">{say.only-generated}</label>
				</div>
			</form>
		</div>
	</div>
</div>
